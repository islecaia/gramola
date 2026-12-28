import { bloqueosTrasSonar } from "@/lib/bloqueo";
import { MENSAJE_SALA_VACIA, MENSAJE_SIN_CANDIDATAS, artistasDeSala, elegirAleatorias, elegirSemillas } from "@/lib/aleatorias";
import { DUPLICADO, abrirSalaConSesion, error, leerDuracionMaxima, marcarActividad } from "@/lib/api";
import { detectarEstilo } from "@/lib/deteccion-estilo";
import { leerModoEstilos } from "@/lib/modo-estilos";
import { puede } from "@/lib/permisos";
import { ErrorYoutube, buscarVideos, type VideoYoutube } from "@/lib/youtube";

const MENSAJE_SIN_BUSQUEDA: Record<string, string> = {
  "sin-clave": "El buscador de YouTube no está configurado todavía.",
  cuota: "El buscador de YouTube ha llegado a su límite de hoy.",
  fallo: "El buscador de YouTube no responde ahora mismo.",
};

/** Cuántas canciones recientes de la sala se miran para sacar artistas. */
const CANCIONES_DE_LA_SALA = 40;

/**
 * FR-047: «🎲 Aleatorias». Anfitrión y admins añaden hasta 5 canciones parecidas a las de la sala, al final de la
 * cola y puestas por «Gramola» (added_by null). Como mucho 2 búsquedas de YouTube por pulsación (elegirSemillas).
 * Cuerpo: { token }.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/aleatorias">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, yo } = abierta;
  if (!puede(yo.rol, "anadirAleatorias")) return error("Solo el anfitrión o un admin pueden añadir aleatorias.", 403);

  // Lo que hay en la sala: en cola, sonando y lo que ya sonó, lo más reciente primero. Las quitadas no cuentan.
  const { data: filas } = await db
    .from("queue_items")
    .select("title, channel")
    .eq("room_id", sala.id)
    .in("status", ["queued", "playing", "played", "skipped"])
    .order("added_at", { ascending: false })
    .limit(CANCIONES_DE_LA_SALA);
  const canciones = (filas ?? []).map((f) => ({ titulo: f.title as string, canal: f.channel as string }));
  const artistas = artistasDeSala(canciones);
  if (artistas.length === 0) return error(MENSAJE_SALA_VACIA, 422);

  // Lo que ya espera o suena, entero (no solo lo reciente): no se repite.
  const { data: enSala } = await db.from("queue_items").select("youtube_id").eq("room_id", sala.id).in("status", ["queued", "playing"]);
  const yaEnSala = new Set((enSala ?? []).map((f) => f.youtube_id as string));

  const semillas = elegirSemillas(artistas, Math.random);
  let videos: VideoYoutube[];
  try {
    videos = (await Promise.all(semillas.map((a) => buscarVideos(a)))).flat();
  } catch (e) {
    const motivo = e instanceof ErrorYoutube ? e.motivo : "fallo";
    return error(`${MENSAJE_SIN_BUSQUEDA[motivo]} Prueba más tarde.`, 503);
  }

  const [bloqueos, maxMin, modo] = await Promise.all([
    bloqueosTrasSonar(db, sala.id, videos.map((v) => v.youtubeId)),
    leerDuracionMaxima(db, sala.id),
    leerModoEstilos(db, sala.id),
  ]);
  const elegidas = elegirAleatorias(videos, { artistas: semillas, yaEnSala, bloqueados: new Set(bloqueos.keys()), maxMin }, Math.random);
  if (elegidas.length === 0) return error(MENSAJE_SIN_CANDIDATAS, 404);

  // Estilo como al añadir una canción (FR-025, FR-031): las de estilos no admitidos no entran.
  const hayNoAdmitidos = modo.estilos.some((e) => e.excluido);
  const base = Date.now() / 1000;
  let anadidas = 0;
  for (const [i, v] of elegidas.entries()) {
    const deteccion = modo.activo || hayNoAdmitidos ? await detectarEstilo(v, modo.estilos) : null;
    if (deteccion?.estilo?.excluido) continue;
    const { error: fallo } = await db.from("queue_items").insert({
      room_id: sala.id,
      youtube_id: v.youtubeId,
      title: v.titulo.slice(0, 200),
      channel: v.canal.slice(0, 100),
      duration_s: v.duracionS ?? 0,
      thumbnail: v.miniatura,
      added_by: null,
      style_id: deteccion?.estilo?.id ?? null,
      position: base + i * 0.001,
    });
    // Si alguien la añadió a la vez, el índice de repetidas la rechaza: se sigue con las demás.
    if (!fallo) anadidas++;
    else if (fallo.code !== DUPLICADO) break;
  }
  if (anadidas === 0) return error(MENSAJE_SIN_CANDIDATAS, 404);
  marcarActividad(db, sala.id, yo.id);
  return Response.json({ anadidas }, { status: 201 });
}
