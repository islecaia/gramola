import { abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import type { SupabaseClient } from "@supabase/supabase-js";
import { puede, puedeCambiarEstilo, puedeQuitarCancion } from "@/lib/permisos";
import { posicionEntre } from "@/lib/reglas-cola";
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
  marcarActividad(db, sala.id, yo.id);
  return new Response(null, { status: 204 });
}

/**
 * PATCH /cola/[id]: o colocar la canción arrastrada (`{ token, colocar: { despuesDe, antesDe } }`, FR-017)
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
  if (cuerpo.colocar !== undefined) return colocar(db, sala, yo, id, cuerpo.colocar);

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
  const { data: estilo } = await db.from("styles").select("id, name, excluded").eq("id", estiloId).eq("room_id", sala.id).maybeSingle();
  if (!estilo) return error("Ese estilo no existe en esta sala.", 400);
  if (estilo.excluded) return error(`En esta sala no se admite ${estilo.name}.`, 422);

  await db.from("queue_items").update({ style_id: estilo.id }).eq("id", id).eq("status", "queued");
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ estilo: { id: estilo.id, nombre: estilo.name } });
}

/**
 * FR-017: anfitrión y admins colocan una canción arrastrada entre dos de la cola (`despuesDe` y `antesDe`,
 * ids o null en un extremo). Su position pasa a estar entre las de esas dos. La interfaz las elige con
 * `vecinasAlSoltar`: con el modo por estilos son las vecinas de su mismo estilo (el orden dentro de los bloques).
 */
async function colocar(db: SupabaseClient, sala: SalaPublica, yo: Participante, id: string, destino: unknown) {
  if (!puede(yo.rol, "reordenar")) return error("Solo el anfitrión o un admin pueden reordenar la cola.", 403);
  const d = destino && typeof destino === "object" ? (destino as Record<string, unknown>) : {};
  const ids = [id, d.despuesDe, d.antesDe].filter((x): x is string => typeof x === "string" && x !== "");

  const { data } = await db.from("queue_items").select("id, position").eq("room_id", sala.id).eq("status", "queued").in("id", ids);
  const posicion = new Map((data ?? []).map((f) => [f.id as string, f.position as number]));
  if (!posicion.has(id)) return error("Esa canción ya no está en la cola.", 404);
  const de = (x: unknown) => (typeof x === "string" && x && x !== id ? (posicion.get(x) ?? undefined) : null);
  const despues = de(d.despuesDe);
  const antes = de(d.antesDe);
  // Una vecina que ya no está en la cola (alguien la quitó o empezó a sonar): se pide recargar.
  if (despues === undefined || antes === undefined) return error("La cola ha cambiado. Vuelve a intentarlo.", 409);

  const nueva = posicionEntre(despues, antes);
  if (nueva === null) return Response.json({ ok: true });
  // FR-049: queda marcada como movida a mano, y «Mezclar» la deja en su puesto. Sin la migración 0016, se coloca sin marca.
  const { error: fallo } = await db.from("queue_items").update({ position: nueva, moved_by_hand: true }).eq("id", id).eq("status", "queued");
  // 42703 (Postgres) o PGRST204 (PostgREST): la columna no existe todavía.
  if (fallo && (fallo.code === "42703" || fallo.code === "PGRST204"))
    await db.from("queue_items").update({ position: nueva }).eq("id", id).eq("status", "queued");
  else if (fallo) return error("No se pudo mover la canción. Vuelve a intentarlo.", 500);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ ok: true });
}
