import Anthropic from "@anthropic-ai/sdk";
import { estiloReserva, normalizarNombre, ordenarEstilos, type Estilo } from "./estilos";

/**
 * HU9, FR-025: detección automática del estilo de una canción (solo en el servidor).
 * 1) Género del catálogo de Apple Music (iTunes Search API, gratis y sin clave), mapeado a los estilos de la sala.
 * 2) Si iTunes no encuentra la canción o falla: clasificación con Claude Haiku (si hay ANTHROPIC_API_KEY).
 * 3) Si nada funciona: «Otros». Quien la añade puede corregirlo después (FR-025b).
 * Nunca lanza: si algo falla, la canción se añade igual con «Otros».
 */

export type FuenteEstilo = "itunes" | "claude" | "otros";

// ---------------------------------------------------------------------------
// Limpieza del título de YouTube (lógica pura, con tests)
// ---------------------------------------------------------------------------

/** Lo que sobra en los títulos de YouTube para buscar en un catálogo de música. */
const RUIDO =
  /\b(official|oficial|music|musical|video|vídeo|videoclip|clip|lyrics?|letra|audio|visuali[sz]er|hd|hq|4k|remaster(ed)?|en vivo|live|directo)\b/gi;

/** Quita «(Official Video)», «[Lyrics]», «| Canal», «ft. Otro», emojis y signos sueltos. */
export function limpiarTitulo(titulo: string): string {
  return titulo
    .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, " ")
    .replace(/\s[|｜/].*$/, " ")
    .replace(/\s(ft|feat|featuring)\.?\s.*?(?=\s[-–—]\s|$)/gi, " ")
    .replace(RUIDO, " ")
    .replace(/["“”«»#*]/g, " ")
    .replace(/[^\p{L}\p{N}\s'&.,!?-]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s-–—]+|[\s-–—]+$/g, "")
    .trim();
}

/** El nombre del artista a partir del canal: «Artista - Topic», «ArtistaVEVO», «Artista Oficial». */
export function limpiarCanal(canal: string): string {
  return canal
    .replace(/\s*-\s*(topic|tema)$/i, "")
    .replace(/vevo$/i, "")
    .replace(/\b(official|oficial|music|tv|channel|canal)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Artista y canción de un vídeo. Si el título es «Artista - Canción» se parte por el guion;
 * si no, el artista sale del canal.
 */
export function artistaYCancion(titulo: string, canal: string): { artista: string; cancion: string } {
  const partes = titulo.split(/\s[-–—]\s/);
  if (partes.length >= 2) {
    const artista = limpiarTitulo(partes[0]);
    const cancion = limpiarTitulo(partes.slice(1).join(" "));
    if (artista && cancion) return { artista, cancion };
  }
  return { artista: limpiarCanal(canal), cancion: limpiarTitulo(titulo) };
}

/** Texto para buscar en iTunes: «artista canción», sin repetir el artista si ya va en el título. */
export function terminoBusqueda(titulo: string, canal: string): string {
  const { artista, cancion } = artistaYCancion(titulo, canal);
  if (!artista || normalizarNombre(cancion).includes(normalizarNombre(artista))) return cancion;
  return `${artista} ${cancion}`.trim();
}

// ---------------------------------------------------------------------------
// Mapeo de géneros a los estilos de la sala (lógica pura, con tests)
// ---------------------------------------------------------------------------

/**
 * Familias de géneros, en orden de prioridad («Pop latino» es Latino antes que Pop).
 * `claves`: palabras que aparecen en el género (iTunes en inglés o en español).
 * `nombres`: cómo puede llamarse ese estilo en la sala.
 */
const FAMILIAS: { claves: string[]; nombres: string[] }[] = [
  {
    claves: ["latin", "latina", "latino", "reggaeton", "urbano", "salsa", "bachata", "cumbia", "merengue", "regional mexicano", "tropical", "dembow"],
    nombres: ["latino", "latina", "latin", "musica latina", "urbano latino"],
  },
  {
    claves: ["electronic", "electronica", "dance", "house", "techno", "edm", "trance", "dubstep", "drum & bass", "drum and bass"],
    nombres: ["electronica", "electronic", "electro", "dance", "edm"],
  },
  {
    claves: ["rock", "alternative", "alternativa", "alternativo", "metal", "punk", "indie", "grunge"],
    nombres: ["rock", "indie", "alternativo"],
  },
  { claves: ["hip-hop", "hip hop", "rap", "trap"], nombres: ["hip hop", "hip-hop", "rap", "trap", "urbano"] },
  { claves: ["r&b", "soul", "funk"], nombres: ["r&b", "soul", "funk"] },
  { claves: ["jazz", "blues"], nombres: ["jazz", "blues"] },
  { claves: ["reggae"], nombres: ["reggae"] },
  { claves: ["flamenco", "rumba", "copla"], nombres: ["flamenco", "rumba"] },
  { claves: ["pop", "k-pop", "j-pop", "cantautor", "singer/songwriter"], nombres: ["pop"] },
];

function contienePalabra(texto: string, palabra: string): boolean {
  const escapada = palabra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escapada}($|[^\\p{L}])`, "u").test(texto);
}

/**
 * El estilo de la sala que corresponde a un género (de iTunes o de Claude), o null si ninguno.
 * 1) nombre igual; 2) familia de géneros conocida que exista en la sala; 3) estilo personalizado por nombre.
 */
export function mapearGenero(genero: string, estilos: readonly Estilo[]): Estilo | null {
  const g = normalizarNombre(genero);
  if (!g) return null;
  const orden = ordenarEstilos(estilos);
  const exacto = orden.find((e) => normalizarNombre(e.nombre) === g);
  if (exacto) return exacto;

  for (const familia of FAMILIAS) {
    if (!familia.claves.some((c) => contienePalabra(g, c))) continue;
    const enSala = orden.find((e) => familia.nombres.includes(normalizarNombre(e.nombre)));
    if (enSala) return enSala;
  }

  // Estilos que la sala inventó: «Reguetón» ↔ «Reggaeton» no, pero «Indie pop» ↔ «Indie» sí.
  return orden.find((e) => contienePalabra(g, normalizarNombre(e.nombre))) ?? null;
}

// ---------------------------------------------------------------------------
// Fuentes externas
// ---------------------------------------------------------------------------

const TIEMPO_MAX_MS = 4000;
/** iTunes admite unas 20 peticiones por minuto: si avisa de límite, se deja de preguntar un rato. */
const PAUSA_TRAS_LIMITE_MS = 60_000;
let itunesEnPausaHasta = 0;

/** Género principal de la canción en el catálogo de Apple Music, o null si no la encuentra o falla. */
async function generoItunes(termino: string): Promise<string | null> {
  if (!termino || Date.now() < itunesEnPausaHasta) return null;
  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", termino);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", "3");
  url.searchParams.set("country", "ES");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIEMPO_MAX_MS), cache: "no-store" });
    if (res.status === 403 || res.status === 429) {
      itunesEnPausaHasta = Date.now() + PAUSA_TRAS_LIMITE_MS;
      return null;
    }
    if (!res.ok) return null;
    const datos = (await res.json()) as { results?: { primaryGenreName?: unknown }[] };
    const genero = datos.results?.find((r) => typeof r.primaryGenreName === "string")?.primaryGenreName;
    return typeof genero === "string" ? genero : null;
  } catch {
    return null;
  }
}

/** Clasificación con Claude Haiku entre los estilos de la sala, a partir del título y el canal. */
async function estiloClaude(titulo: string, canal: string, estilos: readonly Estilo[]): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const nombres = ordenarEstilos(estilos).map((e) => e.nombre);
  try {
    const client = new Anthropic({ timeout: 8000, maxRetries: 1 });
    const respuesta = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: { estilo: { type: "string", enum: nombres } },
            required: ["estilo"],
            additionalProperties: false,
          },
        },
      },
      system:
        "Clasificas canciones de YouTube en uno de los estilos musicales de una fiesta. " +
        "Usa lo que sepas del artista y la canción. Si no la reconoces o no encaja en ninguno, elige «Otros» si está en la lista.",
      messages: [
        {
          role: "user",
          content: `Título del vídeo: ${titulo}\nCanal: ${canal}\nEstilos posibles: ${nombres.join(", ")}`,
        },
      ],
    });
    if (respuesta.stop_reason === "refusal") return null;
    const texto = respuesta.content.find((b) => b.type === "text");
    if (!texto || texto.type !== "text") return null;
    const { estilo } = JSON.parse(texto.text) as { estilo?: unknown };
    return typeof estilo === "string" ? estilo : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Detección completa, con caché por vídeo
// ---------------------------------------------------------------------------

const MAX_CACHE = 1000;
/** youtube_id → género o estilo detectado (texto), para no repetir peticiones. */
const cache = new Map<string, { texto: string; fuente: FuenteEstilo }>();

function guardar(youtubeId: string, valor: { texto: string; fuente: FuenteEstilo }) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(youtubeId, valor);
}

/**
 * El estilo de la sala para un vídeo (FR-025). Siempre devuelve uno de `estilos` (o null si la sala no tiene ninguno).
 */
export async function detectarEstilo(
  video: { youtubeId: string; titulo: string; canal: string },
  estilos: readonly Estilo[],
): Promise<{ estilo: Estilo | null; fuente: FuenteEstilo }> {
  const reserva = estiloReserva(estilos);
  if (!reserva) return { estilo: null, fuente: "otros" };

  const enCache = cache.get(video.youtubeId);
  if (enCache && enCache.fuente !== "claude") {
    // Un género de iTunes sirve para cualquier sala: se vuelve a mapear con sus estilos.
    return { estilo: (enCache.fuente === "itunes" && mapearGenero(enCache.texto, estilos)) || reserva, fuente: enCache.fuente };
  }

  const genero = await generoItunes(terminoBusqueda(video.titulo, video.canal));
  if (genero) {
    guardar(video.youtubeId, { texto: genero, fuente: "itunes" });
    // iTunes la conoce pero su género no está en la sala (p. ej. «Banda sonora»): «Otros».
    return { estilo: mapearGenero(genero, estilos) ?? reserva, fuente: "itunes" };
  }

  // La respuesta de Claude depende de los estilos de la sala: se reutiliza solo si coincide con uno.
  const deClaude = enCache?.fuente === "claude" ? enCache.texto : await estiloClaude(video.titulo, video.canal, estilos);
  if (deClaude) {
    const estilo = mapearGenero(deClaude, estilos);
    if (estilo) {
      guardar(video.youtubeId, { texto: deClaude, fuente: "claude" });
      return { estilo, fuente: "claude" };
    }
  }
  return { estilo: reserva, fuente: "otros" };
}
