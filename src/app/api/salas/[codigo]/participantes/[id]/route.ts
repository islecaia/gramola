import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { finExpulsion, validarDuracionExpulsion } from "@/lib/expulsion";
import { motivoNoCambiarRol, motivoNoExpulsar } from "@/lib/permisos";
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
