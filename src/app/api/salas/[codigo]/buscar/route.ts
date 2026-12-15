import { bloqueosTrasSonar, etiquetaBloqueo } from "@/lib/bloqueo";
import { SALA_NO_EXISTE, SIN_BASE_DE_DATOS, SIN_SESION, autenticar, buscarSalaActiva, error } from "@/lib/api";
import { esCodigoValido, limpiarTexto, normalizarCodigo } from "@/lib/sala";
import { supabaseServidor } from "@/lib/supabase-servidor";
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
  const db = supabaseServidor();
  if (!db) return SIN_BASE_DE_DATOS();

  const codigo = normalizarCodigo((await ctx.params).codigo);
  if (!esCodigoValido(codigo)) return SALA_NO_EXISTE();
  const sala = await buscarSalaActiva(db, codigo);
  if (!sala) return SALA_NO_EXISTE();

  const cuerpo = await request.json().catch(() => ({}));
  if (!(await autenticar(db, sala.id, cuerpo.token))) return SIN_SESION();

  const consulta = limpiarTexto(cuerpo.q, 200);
  if (!consulta) return error("Escribe qué quieres buscar.", 400);

  try {
    const id = extraerIdYoutube(consulta);
    if (id) {
      const video = await obtenerVideo(id);
      if (video) return Response.json({ resultados: await marcarSonadas(db, sala.id, [video]) });
      // Una palabra suelta de 11 letras parece un identificador: si no es un vídeo, se busca como texto.
      if (consulta.includes("/") || consulta.includes("."))
        return error("Ese enlace no lleva a ningún vídeo de YouTube disponible.", 404);
    }
    const resultados = await marcarSonadas(db, sala.id, await buscarVideos(consulta));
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
  db: NonNullable<ReturnType<typeof supabaseServidor>>,
  salaId: string,
  videos: ResultadoBusqueda[],
): Promise<ResultadoBusqueda[]> {
  const bloqueos = await bloqueosTrasSonar(db, salaId, videos.map((v) => v.youtubeId));
  return videos.map((v) => {
    const b = bloqueos.get(v.youtubeId);
    return b ? { ...v, yaSono: etiquetaBloqueo(b) } : v;
  });
}
