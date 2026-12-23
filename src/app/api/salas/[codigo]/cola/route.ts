import { bloqueosTrasSonar, mensajeBloqueo } from "@/lib/bloqueo";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DUPLICADO, abrirSalaConSesion, error, marcarActividad } from "@/lib/api";
import { detectarEstilo } from "@/lib/deteccion-estilo";
import { leerModoEstilos } from "@/lib/modo-estilos";
import { TEXTO_NO_ANADIBLE, motivoNoAnadible } from "@/lib/reglas-cola";
import { ErrorYoutube, extraerIdYoutube, obtenerVideo } from "@/lib/youtube";

/**
 * HU3 escenario 2 (FR-006): añade una canción al final de la cola con el alias de quien la pide.
 * Los datos del vídeo se piden a YouTube aquí, no se fían del navegador.
 * El índice único de la base de datos impide duplicados aunque dos personas añadan a la vez (FR-010).
 * Con el modo por estilos (HU9, FR-025) se detecta el estilo aquí y se devuelve para que quien la añade lo vea
 * y pueda corregirlo (FR-025b, PATCH /cola/[id]).
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/cola">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo, yo } = abierta;

  const youtubeId = typeof cuerpo.youtubeId === "string" ? extraerIdYoutube(cuerpo.youtubeId) : null;
  if (!youtubeId) return error("Ese no es un vídeo de YouTube válido.", 400);

  // Lo que hace falta saber se pide todo a la vez: bloqueo tras sonar (FR-011 / FR-012), los datos del vídeo
  // en YouTube y si la sala tiene el modo por estilos. Comprobar el vídeo cuesta 1 unidad de cuota aunque
  // luego resulte bloqueado, a cambio de no esperar una cosa detrás de otra.
  const [bloqueos, resultadoVideo, modo] = await Promise.all([
    bloqueosTrasSonar(db, sala.id, [youtubeId]),
    obtenerVideo(youtubeId).then(
      (v) => ({ v }),
      (e: unknown) => ({ e }),
    ),
    leerModoEstilos(db, sala.id),
  ]);
  const bloqueo = bloqueos.get(youtubeId);
  if (bloqueo) return error(mensajeBloqueo(bloqueo), 409, { yaSono: true });

  if ("e" in resultadoVideo) {
    if (!(resultadoVideo.e instanceof ErrorYoutube)) throw resultadoVideo.e;
    return error("YouTube no responde ahora mismo. Inténtalo en un momento.", 503);
  }
  const video = resultadoVideo.v;
  if (!video) return error("Ese vídeo no existe o no está disponible.", 404);
  // FR-021: ni más de 10 minutos ni directos.
  const noAnadible = motivoNoAnadible(video.duracionS);
  if (noAnadible) return error(TEXTO_NO_ANADIBLE[noAnadible].mensaje, 422);

  // FR-025: estilo automático. Si no se reconoce, «Otros»; si la detección falla, la canción entra igual.
  const deteccion = modo.activo ? await detectarEstilo(video, modo.estilos) : null;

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
      style_id: deteccion?.estilo?.id ?? null,
    })
    .select("id")
    .single();

  if (fallo?.code === DUPLICADO) {
    const posicion = await posicionEnCola(db, sala.id, video.youtubeId);
    return error(posicion ? `Ya está en la cola (posición ${posicion}).` : "Ya está sonando.", 409);
  }
  if (!cancion) return error("No se pudo añadir la canción. Inténtalo de nuevo.", 500);

  marcarActividad(db, sala.id, yo.id);
  const estilo = deteccion?.estilo ? { id: deteccion.estilo.id, nombre: deteccion.estilo.nombre, fuente: deteccion.fuente } : null;
  return Response.json({ id: cancion.id, titulo: video.titulo, estilo }, { status: 201 });
}

/** Posición (1, 2, 3…) de una canción entre las que esperan; null si está sonando. */
async function posicionEnCola(db: SupabaseClient, salaId: string, youtubeId: string) {
  const { data } = await db
    .from("queue_items")
    .select("youtube_id")
    .eq("room_id", salaId)
    .eq("status", "queued")
    .order("position");
  const i = (data ?? []).findIndex((f) => f.youtube_id === youtubeId);
  return i === -1 ? null : i + 1;
}
