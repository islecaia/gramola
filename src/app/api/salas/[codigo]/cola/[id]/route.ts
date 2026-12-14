import { SALA_NO_EXISTE, SIN_BASE_DE_DATOS, SIN_SESION, autenticar, buscarSalaActiva, error, marcarActividad } from "@/lib/api";
import { esCodigoValido, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";

/**
 * Quitar una canción que espera en la cola.
 * FR-018: un invitado solo quita las suyas; anfitrión y administradores, cualquiera (FR-017).
 */
export async function DELETE(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola/[id]">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const { codigo: crudo, id } = await ctx.params;
  const codigo = normalizarCodigo(crudo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const yo = await autenticar(db, sala.id, cuerpo.token);
  if (!yo) return SIN_SESION();

  const { data: cancion } = await db
    .from("queue_items")
    .select("id, added_by, status")
    .eq("id", id)
    .eq("room_id", sala.id)
    .maybeSingle();
  if (!cancion || cancion.status !== "queued") return error("Esa canción ya no está en la cola.", 404);
  if (yo.rol === "guest" && cancion.added_by !== yo.id) return error("Solo puedes quitar tus propias canciones.", 403);

  await db.from("queue_items").update({ status: "removed" }).eq("id", id).eq("status", "queued");
  await marcarActividad(db, sala.id, yo.id);
  return new Response(null, { status: 204 });
}
