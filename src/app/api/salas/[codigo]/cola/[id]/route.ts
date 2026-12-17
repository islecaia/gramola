import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { puedeCambiarEstilo, puedeQuitarCancion } from "@/lib/permisos";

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

/**
 * Cambiar el estilo de una canción que espera (HU9): quien la añadió corrige el detectado (FR-025b);
 * anfitrión y administradores, el de cualquiera (FR-029). Cuerpo: { token, estiloId }.
 * Al cambiarlo, la canción pasa al bloque de su nuevo estilo (escenario 6): el orden se calcula al vuelo.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola/[id]">) {
  const { codigo, id } = await ctx.params;
  const abierta = await abrirSalaConSesion(request, codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;

  const { data: cancion } = await db
    .from("queue_items")
    .select("id, added_by, status")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle();
  if (!cancion || cancion.status !== "queued") return error("Esa canción ya no está en la cola.", 404);
  if (!puedeCambiarEstilo(yo, cancion.added_by))
    return error("Solo quien la añadió, el anfitrión o un admin pueden cambiar su estilo.", 403);

  const estiloId = typeof cuerpo.estiloId === "string" ? cuerpo.estiloId : "";
  const { data: estilo } = await db.from("styles").select("id, name").eq("id", estiloId).eq("room_id", sala.id).maybeSingle();
  if (!estilo) return error("Ese estilo no existe en esta sala.", 400);

  await db.from("queue_items").update({ style_id: estilo.id }).eq("id", id).eq("status", "queued");
  await marcarActividad(db, sala.id, yo.id);
  return Response.json({ estilo: { id: estilo.id, nombre: estilo.name } });
}
