import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import type { SupabaseClient } from "@supabase/supabase-js";
import { leerModoEstilos } from "@/lib/modo-estilos";
import { puede, puedeCambiarEstilo, puedeQuitarCancion } from "@/lib/permisos";
import { vecinoAlMover } from "@/lib/reglas-cola";
import type { Participante, SalaPublica } from "@/lib/tipos";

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
 * PATCH /cola/[id]: o mover la canción (`{ token, mover: "subir" | "bajar" }`, FR-017)
 * o cambiar su estilo (`{ token, estiloId }`, HU9).
 *
 * Cambiar el estilo de una canción que espera (HU9): quien la añadió corrige el detectado (FR-025b);
 * anfitrión y administradores, el de cualquiera (FR-029). Cuerpo: { token, estiloId }.
 * Al cambiarlo, la canción pasa al bloque de su nuevo estilo (escenario 6): el orden se calcula al vuelo.
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola/[id]">) {
  const { codigo, id } = await ctx.params;
  const abierta = await abrirSalaConSesion(request, codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;
  if (cuerpo.mover !== undefined) return mover(db, sala, yo, id, cuerpo.mover);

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

/**
 * FR-017: anfitrión y admins suben o bajan una canción de la cola intercambiando su posición con la vecina.
 * Con el modo por estilos se mueve dentro de su estilo (el orden que cuenta dentro de los bloques, FR-028).
 */
async function mover(db: SupabaseClient, sala: SalaPublica, yo: Participante, id: string, direccion: unknown) {
  if (!puede(yo.rol, "reordenar")) return error("Solo el anfitrión o un admin pueden reordenar la cola.", 403);
  if (direccion !== "subir" && direccion !== "bajar") return error("Indica si la canción sube o baja.", 400);

  const [{ data: cola }, modo] = await Promise.all([
    db.from("queue_items").select("id, style_id, position").eq("room_id", sala.id).eq("status", "queued").order("position"),
    leerModoEstilos(db, sala.id),
  ]);
  const filas = (cola ?? []).map((f) => ({ id: f.id as string, estiloId: f.style_id as string | null, posicion: f.position as number }));
  const yoFila = filas.find((f) => f.id === id);
  if (!yoFila) return error("Esa canción ya no está en la cola.", 404);
  const vecinoId = vecinoAlMover(filas, id, direccion, modo.activo);
  if (!vecinoId) return Response.json({ ok: true, movida: false });
  const vecino = filas.find((f) => f.id === vecinoId)!;

  // Intercambio de posiciones (solo si siguen en la cola).
  await db.from("queue_items").update({ position: vecino.posicion }).eq("id", yoFila.id).eq("status", "queued");
  await db.from("queue_items").update({ position: yoFila.posicion }).eq("id", vecino.id).eq("status", "queued");
  await marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true, movida: true });
}
