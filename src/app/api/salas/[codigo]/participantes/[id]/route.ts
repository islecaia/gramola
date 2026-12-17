import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { motivoNoCambiarRol } from "@/lib/permisos";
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
  await marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}
