import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { expulsionVigente, finExpulsion, validarDuracionExpulsion } from "@/lib/expulsion";
import { motivoNoCambiarRol, motivoNoExpulsar, motivoNoTraspasar } from "@/lib/permisos";
import type { Rol } from "@/lib/tipos";

/**
 * HU7: cambiar el rol de un participante. Cuerpo: { token, rol: "admin" | "guest" }.
 * - «Hacer admin» (FR-016): el anfitrión o un administrador, a un invitado.
 * - «Quitar admin» (FR-016, decisión 7): solo el anfitrión, a un administrador, que vuelve a invitado.
 * - Al anfitrión nadie le cambia el rol.
 * Las reglas están en `lib/permisos.ts`.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/participantes/[id]">) {
  const { codigo, id } = await ctx.params;
  const abierta = await abrirSalaConSesion(request, codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (cuerpo.expulsar !== undefined || cuerpo.readmitir !== undefined) return expulsar(abierta, id);
  if (cuerpo.anfitrion === true) return traspasar(abierta, id);

  const nuevo = cuerpo.rol;
  if (nuevo !== "admin" && nuevo !== "guest") return error("Rol no válido.", 400);

  const { data: otro } = await db
    .from("participants")
    .select("id, role")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle<{ id: string; role: Rol }>();
  if (!otro) return error("Esa persona ya no está en la sala.", 404);

  const motivo = motivoNoCambiarRol(yo, { rol: otro.role }, nuevo);
  if (motivo) return error(motivo, 403);
  if (otro.role === nuevo) return Response.json({ ok: true });

  // Solo cambia si sigue teniendo el rol que se ha comprobado (dos cambios a la vez no se pisan).
  const { error: fallo } = await db
    .from("participants")
    .update({ role: nuevo })
    .eq("id", otro.id)
    .eq("role", otro.role);
  if (fallo) return error("No se pudo cambiar el rol.", 500);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}

/**
 * FR-042: pasar el anfitrión a otra persona (`{ token, anfitrion: true }`). Solo el anfitrión, a alguien de la sala
 * que no esté expulsado (`motivoNoTraspasar`). Quien lo era pasa a administrador. Lo hace la función
 * `traspasar_anfitrion` (migración 0012) en una sola transacción: nunca hay cero ni dos anfitriones.
 */
async function traspasar({ db, sala, yo }: Exclude<Awaited<ReturnType<typeof abrirSalaConSesion>>, Response>, id: string) {
  const { data: otro } = await db
    .from("participants")
    .select("id, role, expelled_at, expelled_until")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle<{ id: string; role: Rol; expelled_at: string | null; expelled_until: string | null }>();
  if (!otro) return error("Esa persona ya no está en la sala.", 404);
  const motivo = motivoNoTraspasar(yo, { id: otro.id, rol: otro.role, fuera: expulsionVigente(otro, Date.now()) !== null });
  if (motivo) return error(motivo, 403);

  const { data: hecho, error: fallo } = await db.rpc("traspasar_anfitrion", { p_sala: sala.id, p_antiguo: yo.id, p_nuevo: otro.id });
  if (fallo) {
    // Sin la función (migración 0012 sin aplicar), PostgREST responde PGRST202; Postgres, 42883.
    if (fallo.code === "PGRST202" || fallo.code === "42883")
      return error("Falta aplicar la migración 0012 en Supabase: no ha cambiado nada.", 503);
    // La función se deshace entera (raise exception, código P0001) si esa persona ya no vale: la sacaron a la vez.
    if (fallo.code === "P0001")
      return error("No se pudo pasar el anfitrión: esa persona ya no puede serlo. No ha cambiado nada.", 409);
    return error("No se pudo pasar el anfitrión. Inténtalo de nuevo: no ha cambiado nada.", 500);
  }
  if (hecho !== true) return error("Ya no eres el anfitrión: no ha cambiado nada.", 409);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}

/**
 * HU12 / FR-032: expulsar (`{ token, expulsar: { minutos: 1–1440 | null } }`, null = sin límite) o readmitir
 * (`{ token, readmitir: true }`). Al expulsar, sus canciones que esperan salen de la cola (decisión de Ismael, 23/12).
 * El anfitrión saca a invitados y admins; un admin, solo a invitados (`motivoNoExpulsar`).
 */
async function expulsar({ db, sala, cuerpo, yo }: Exclude<Awaited<ReturnType<typeof abrirSalaConSesion>>, Response>, id: string) {
  const { data: otro } = await db
    .from("participants")
    .select("id, role")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle<{ id: string; role: Rol }>();
  if (!otro) return error("Esa persona ya no está en la sala.", 404);
  const motivo = motivoNoExpulsar(yo, { id: otro.id, rol: otro.role });
  if (motivo) return error(motivo, 403);

  if (cuerpo.readmitir === true) {
    const { error: fallo } = await db.from("participants").update({ expelled_at: null, expelled_until: null }).eq("id", otro.id);
    if (fallo) return error("No se pudo readmitir.", 500);
    marcarActividad(db, sala.id, yo.id);
    return Response.json({ ok: true });
  }

  const pedido = cuerpo.expulsar && typeof cuerpo.expulsar === "object" ? (cuerpo.expulsar as Record<string, unknown>).minutos : undefined;
  const duracion = validarDuracionExpulsion(pedido);
  if (!duracion.ok) return error("Elige de 1 a 1440 minutos, o sin límite.", 400);
  const ahora = Date.now();
  const { error: fallo } = await db
    .from("participants")
    .update({ expelled_at: new Date(ahora).toISOString(), expelled_until: finExpulsion(ahora, duracion.minutos) })
    .eq("id", otro.id);
  if (fallo) return error("No se pudo sacar de la sala.", 500);
  await db.from("queue_items").update({ status: "removed" }).eq("room_id", sala.id).eq("status", "queued").eq("added_by", otro.id);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}
