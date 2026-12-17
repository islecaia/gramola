import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { puedeQuitarCancion } from "@/lib/permisos";

/**
 * Quitar una canción que espera en la cola.
 * FR-018: un invitado solo quita las suyas; anfitrión y administradores, cualquiera (FR-017).
 */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola/[id]">) {
  const { codigo, id } = await ctx.params;
  const abierta = await abrirSalaConSesion(request, codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo } = abierta;

  const { data: cancion } = await db
    .from("queue_items")
    .select("id, added_by, status")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle();
  if (!cancion || cancion.status !== "queued") return error("Esa canción ya no está en la cola.", 404);
  if (!puedeQuitarCancion(yo, cancion.added_by)) return error("Solo puedes quitar tus propias canciones.", 403);

  await db.from("queue_items").update({ status: "removed" }).eq("id", id).eq("status", "queued");
  await marcarActividad(db, sala.id, yo.id);
  return new Response(null, { status: 204 });
}
