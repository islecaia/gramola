import { artistaYCancion } from "./deteccion-estilo";
import { normalizarNombre } from "./estilos";
import { motivoNoAnadible } from "./reglas-cola";

/**
 * Aleatorias (FR-047, gdd/encargos/aleatorias.md): canciones parecidas a las de la sala, con un botón.
 * Lógica pura; la ruta POST /api/salas/[codigo]/aleatorias busca en YouTube y aplica las reglas de la sala.
 */

/** Canciones que se añaden en cada pulsación, como mucho. */
export const N_ALEATORIAS = 5;
/** Artistas que se buscan en YouTube en cada pulsación: cada búsqueda gasta 100 de las 10.000 unidades diarias. */
export const MAX_SEMILLAS = 2;

export const MENSAJE_SALA_VACIA = "Añade alguna canción primero: las aleatorias se eligen a partir de lo que suena en la sala.";
export const MENSAJE_SIN_CANDIDATAS = "No he encontrado canciones nuevas parecidas. Prueba otra vez en un rato.";

/** Los artistas de las canciones de la sala, sin vacíos ni repetidos (sin mayúsculas ni acentos), en el orden recibido. */
export function artistasDeSala(canciones: readonly { titulo: string; canal: string }[]): string[] {
  const vistos = new Set<string>();
  const artistas: string[] = [];
  for (const c of canciones) {
    const { artista } = artistaYCancion(c.titulo, c.canal);
    const clave = normalizarNombre(artista);
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    artistas.push(artista);
  }
  return artistas;
}

/** Baraja una copia con `azar` (Fisher-Yates). */
function barajar<T>(lista: readonly T[], azar: () => number): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(azar() * (i + 1)));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/** Hasta MAX_SEMILLAS artistas distintos de la lista, elegidos al azar: los que se buscarán en YouTube. */
export function elegirSemillas(artistas: readonly string[], azar: () => number): string[] {
  return barajar(artistas, azar).slice(0, MAX_SEMILLAS);
}

/**
 * Hasta N_ALEATORIAS candidatos que se pueden añadir, en orden aleatorio y sin repetir: ni en la sala ni bloqueados,
 * de 60 s o más y dentro de la duración máxima, y con alguno de los artistas en el título o en el canal.
 */
export function elegirAleatorias<T extends { youtubeId: string; titulo: string; canal: string; duracionS: number | null }>(
  candidatos: readonly T[],
  ctx: { artistas: readonly string[]; yaEnSala: ReadonlySet<string>; bloqueados: ReadonlySet<string>; maxMin: number | null },
  azar: () => number,
): T[] {
  const artistas = ctx.artistas.map(normalizarNombre).filter(Boolean);
  const vistos = new Set<string>();
  const validos = candidatos.filter((c) => {
    if (vistos.has(c.youtubeId) || ctx.yaEnSala.has(c.youtubeId) || ctx.bloqueados.has(c.youtubeId)) return false;
    if (c.duracionS === null || c.duracionS < 60 || motivoNoAnadible(c.duracionS, ctx.maxMin) !== null) return false;
    const texto = normalizarNombre(`${c.titulo} ${c.canal}`);
    if (!artistas.some((a) => texto.includes(a))) return false;
    vistos.add(c.youtubeId);
    return true;
  });
  return barajar(validos, azar).slice(0, N_ALEATORIAS);
}
