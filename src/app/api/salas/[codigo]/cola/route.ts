import { bloqueosTrasSonar, mensajeBloqueo } from "@/lib/bloqueo";
import { DUPLICADO, SALA_NO_EXISTE, SIN_BASE_DE_DATOS, SIN_SESION, autenticar, buscarSalaActiva, error, marcarActividad } from "@/lib/api";
import { esCodigoValido, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { DURACION_MAXIMA_S } from "@/lib/tipos";
import { ErrorYoutube, extraerIdYoutube, obtenerVideo } from "@/lib/youtube";

/**
 * HU3 escenario 2 (FR-006): añade una canción al final de la cola con el alias de quien la pide.
 * Los datos del vídeo se piden a YouTube aquí, no se fían del navegador.
 * El índice único de la base de datos impide duplicados aunque dos personas añadan a la vez (FR-010).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola">) {
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  const yo = await autenticar(db, sala.id, cuerpo.token);
  if (!yo) return SIN_SESION();

  const youtubeId = typeof cuerpo.youtubeId === "string" ? extraerIdYoutube(cuerpo.youtubeId) : null;
  if (!youtubeId) return error("Ese no es un vídeo de YouTube válido.", 400);

  // FR-011 / FR-012: bloqueo tras sonar (antes de gastar cuota de YouTube).
  const bloqueo = (await bloqueosTrasSonar(db, sala.id, [youtubeId])).get(youtubeId);
  if (bloqueo) return error(mensajeBloqueo(bloqueo), 409, { yaSono: true });

  let video;
  try {
    video = await obtenerVideo(youtubeId);
  } catch (e) {
    if (!(e instanceof ErrorYoutube)) throw e;
    return error("YouTube no responde ahora mismo. Inténtalo en un momento.", 503);
  }
  if (!video) return error("Ese vídeo no existe o no está disponible.", 404);
  if (video.duracionS !== null && video.duracionS > DURACION_MAXIMA_S)
    return error("Dura más de 10 minutos: no se puede añadir.", 422);
  if (video.duracionS === 0) return error("Los directos no se pueden añadir.", 422);

  const { data: cancion, error: fallo } = await db
    .from("queue_items")
    .insert({
      room_id: sala.id,
      youtube_id: video.youtubeId,
      title: video.titulo.slice(0, 200),
      channel: video.canal.slice(0, 100),
      // Sin clave o sin cuota de YouTube no se sabe la duración: se guarda 0 («desconocida»).
      duration_s: video.duracionS ?? 0,
      thumbnail: video.miniatura,
      added_by: yo.id,
    })
    .select("id")
    .single();

  if (fallo?.code === DUPLICADO) {
    const posicion = await posicionEnCola(db, sala.id, video.youtubeId);
    return error(posicion ? `Ya está en la cola (posición ${posicion}).` : "Ya está sonando.", 409);
  }
  if (!cancion) return error("No se pudo añadir la canción. Inténtalo de nuevo.", 500);

  await marcarActividad(db, sala.id, yo.id);
  return Response.json({ id: cancion.id, titulo: video.titulo }, { status: 201 });
}

/** Posición (1, 2, 3…) de una canción entre las que esperan; null si está sonando. */
async function posicionEnCola(db: NonNullable<ReturnType<typeof supabaseServidor>>, salaId: string, youtubeId: string) {
  const { data } = await db
    .from("queue_items")
    .select("youtube_id")
    .eq("room_id", salaId)
    .eq("status", "queued")
    .order("position");
  const i = (data ?? []).findIndex((f) => f.youtube_id === youtubeId);
  return i === -1 ? null : i + 1;
}
