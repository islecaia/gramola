// Solo para rutas API del servidor: usa YOUTUBE_API_KEY, que nunca debe llegar al navegador.

/** Vídeo de YouTube tal como lo usa la app. `duracionS` es null si no se pudo saber (sin clave o sin cuota). */
export interface VideoYoutube {
  youtubeId: string;
  titulo: string;
  canal: string;
  duracionS: number | null;
  miniatura: string;
}

/** Motivo por el que YouTube no ha respondido como esperábamos. */
export type FalloYoutube = "sin-clave" | "cuota" | "fallo";

export class ErrorYoutube extends Error {
  motivo: FalloYoutube;
  constructor(motivo: FalloYoutube) {
    super(motivo);
    this.motivo = motivo;
  }
}

const API = "https://www.googleapis.com/youtube/v3";
const ID_VALIDO = /^[A-Za-z0-9_-]{11}$/;

/**
 * Saca el identificador de un enlace de YouTube (watch, youtu.be, shorts, embed, live, music)
 * o de un identificador suelto de 11 caracteres. Devuelve null si no es un enlace de YouTube.
 */
export function extraerIdYoutube(texto: string): string | null {
  const limpio = texto.trim();
  if (ID_VALIDO.test(limpio)) return limpio;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(limpio) ? limpio : `https://${limpio}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v");
    if (!id) {
      const [, tipo, valor] = url.pathname.split("/");
      if (["shorts", "embed", "live", "v"].includes(tipo)) id = valor ?? null;
    }
  }
  return id && ID_VALIDO.test(id) ? id : null;
}

/** Convierte una duración ISO 8601 de YouTube («PT1H2M3S») a segundos. */
export function segundosDesdeISO(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 0;
  const [, d, h, min, s] = m.map((v) => Number(v ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

function clave(): string {
  const valor = process.env.YOUTUBE_API_KEY;
  if (!valor) throw new ErrorYoutube("sin-clave");
  return valor;
}

async function llamar(ruta: string, params: Record<string, string>) {
  const url = new URL(`${API}/${ruta}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", clave());
  const res = await fetch(url, { cache: "no-store" });
  if (res.ok) return res.json();
  const cuerpo = await res.json().catch(() => null);
  const razon: string | undefined = cuerpo?.error?.errors?.[0]?.reason;
  if (res.status === 403 && razon && /quota|rateLimit/i.test(razon)) throw new ErrorYoutube("cuota");
  throw new ErrorYoutube("fallo");
}

interface ItemVideos {
  id: string;
  snippet: { title: string; channelTitle: string; thumbnails?: Record<string, { url: string }> };
  contentDetails: { duration: string };
}

function aVideo(item: ItemVideos): VideoYoutube {
  const t = item.snippet.thumbnails ?? {};
  return {
    youtubeId: item.id,
    titulo: item.snippet.title,
    canal: item.snippet.channelTitle,
    duracionS: segundosDesdeISO(item.contentDetails.duration),
    miniatura: (t.medium ?? t.high ?? t.default)?.url ?? `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`,
  };
}

/** Datos completos (con duración) de varios vídeos, en el mismo orden que los ids. Cuesta 1 unidad de cuota. */
async function detalles(ids: string[]): Promise<VideoYoutube[]> {
  if (ids.length === 0) return [];
  const datos = await llamar("videos", { part: "snippet,contentDetails", id: ids.join(","), maxResults: "50" });
  const porId = new Map<string, VideoYoutube>((datos.items as ItemVideos[]).map((i) => [i.id, aVideo(i)]));
  return ids.map((id) => porId.get(id)).filter((v): v is VideoYoutube => Boolean(v));
}

// Caché de búsquedas en memoria (plan.md): cada búsqueda cuesta 100 unidades de las 10.000 diarias.
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { hasta: number; videos: VideoYoutube[] }>();

/** HU3 escenario 1 (FR-004): busca vídeos con miniatura, título, canal y duración. */
export async function buscarVideos(consulta: string): Promise<VideoYoutube[]> {
  const claveCache = consulta.toLowerCase();
  const guardado = cache.get(claveCache);
  if (guardado && guardado.hasta > Date.now()) return guardado.videos;

  const datos = await llamar("search", {
    part: "id",
    type: "video",
    videoEmbeddable: "true",
    maxResults: "12",
    safeSearch: "none",
    q: consulta,
  });
  const ids = (datos.items as { id: { videoId?: string } }[]).map((i) => i.id.videoId).filter((id): id is string => Boolean(id));
  const videos = await detalles(ids);

  if (cache.size > 300) cache.clear();
  cache.set(claveCache, { hasta: Date.now() + CACHE_MS, videos });
  return videos;
}

/**
 * Datos de un vídeo concreto (FR-005, pegar enlace). Si la API de datos no está disponible
 * (sin clave o sin cuota), usa oEmbed, que es gratis pero no da la duración.
 */
export async function obtenerVideo(id: string): Promise<VideoYoutube | null> {
  try {
    return (await detalles([id]))[0] ?? null;
  } catch (e) {
    if (!(e instanceof ErrorYoutube) || e.motivo === "fallo") throw e;
  }
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, {
    cache: "no-store",
  });
  if (!res.ok) return null;
  const datos = await res.json();
  return {
    youtubeId: id,
    titulo: datos.title ?? "Vídeo de YouTube",
    canal: datos.author_name ?? "",
    duracionS: null,
    miniatura: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  };
}

/**
 * FR-035: duraciones de muchos vídeos a la vez (al importar una copia que no las trae), de 50 en 50 (1 unidad de
 * cuota cada 50). Devuelve las que se conocen; un id que falta en la respuesta es un vídeo que ya no existe.
 * Si YouTube no responde, devuelve null y la canción entra con duración desconocida.
 */
export async function duracionesVideos(ids: string[]): Promise<Map<string, number> | null> {
  const resultado = new Map<string, number>();
  try {
    for (let i = 0; i < ids.length; i += 50) {
      for (const v of await detalles(ids.slice(i, i + 50))) if (v.duracionS !== null) resultado.set(v.youtubeId, v.duracionS);
    }
    return resultado;
  } catch {
    return null;
  }
}
