import { type AjustesBloqueo, bloqueosTrasSonar, etiquetaBloqueo, leerAjustesBloqueo } from "@/lib/bloqueo";
import type { SupabaseClient } from "@supabase/supabase-js";
import { abrirSalaConSesion, error } from "@/lib/api";
import { limpiarTexto } from "@/lib/sala";
import type { ResultadoBusqueda } from "@/lib/tipos";
import { ErrorYoutube, buscarVideos, extraerIdYoutube, obtenerVideo } from "@/lib/youtube";

const MENSAJE_SIN_BUSQUEDA: Record<string, string> = {
  "sin-clave": "El buscador de YouTube no está configurado todavía.",
  cuota: "El buscador de YouTube ha llegado a su límite de hoy.",
  fallo: "El buscador de YouTube no responde ahora mismo.",
};

/**
 * HU3: busca en YouTube desde el servidor (la clave no sale de aquí).
 * Si el texto es un enlace de YouTube, devuelve ese vídeo (FR-005).
 * Solo para participantes de la sala, para no gastar la cuota con visitas de fuera.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/salas/[codigo]/buscar">) {
  const abierta = await abrirSalaConSesion(request, (await ctx.params).codigo);
  if (abierta instanceof Response) return abierta;
  const { db, sala, cuerpo } = abierta;

  const consulta = limpiarTexto(cuerpo.q, 200);
  if (!consulta) return error("Escribe qué quieres buscar.", 400);

  // Los ajustes de bloqueo de la sala se piden ya, mientras YouTube responde, para no esperarlos después.
  const ajustes = leerAjustesBloqueo(db, sala.id);
  ajustes.catch(() => {});
  try {
    const id = extraerIdYoutube(consulta);
    if (id) {
      const video = await obtenerVideo(id);
      if (video) return Response.json({ resultados: await marcarSonadas(db, sala.id, ajustes, [video]) });
      // Una palabra suelta de 11 letras parece un identificador: si no es un vídeo, se busca como texto.
      if (consulta.includes("/") || consulta.includes("."))
        return error("Ese enlace no lleva a ningún vídeo de YouTube disponible.", 404);
    }
    const resultados = await marcarSonadas(db, sala.id, ajustes, await buscarVideos(consulta));
    return Response.json({ resultados });
  } catch (e) {
    const motivo = e instanceof ErrorYoutube ? e.motivo : "fallo";
    return error(`${MENSAJE_SIN_BUSQUEDA[motivo]} Puedes añadir la canción pegando su enlace de YouTube.`, 503, {
      sinBusqueda: true,
    });
  }
}

/** Marca los resultados que ya sonaron y siguen bloqueados (HU5 escenario 4). */
async function marcarSonadas(
  db: SupabaseClient,
  salaId: string,
  ajustes: Promise<AjustesBloqueo | null>,
  videos: ResultadoBusqueda[],
): Promise<ResultadoBusqueda[]> {
  const bloqueos = await bloqueosTrasSonar(db, salaId, videos.map((v) => v.youtubeId), ajustes);
  return videos.map((v) => {
    const b = bloqueos.get(v.youtubeId);
    return b ? { ...v, yaSono: etiquetaBloqueo(b) } : v;
  });
}
