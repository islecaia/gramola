import { BLOQUEO_MIN_MAX, DURACION_MAXIMA_S } from "./tipos";

/**
 * Reglas de qué se puede añadir a la cola que no dependen de la base de datos (FR-021).
 * Las comprueba el servidor al añadir y el buscador para marcar los resultados.
 */
export type MotivoNoAnadible = "demasiado-larga" | "directo";

/** Por qué un vídeo no se puede añadir por su duración. `null` = duración desconocida (sin clave de YouTube): se deja pasar. */
export function motivoNoAnadible(duracionS: number | null): MotivoNoAnadible | null {
  if (duracionS === null) return null;
  if (duracionS === 0) return "directo";
  if (duracionS > DURACION_MAXIMA_S) return "demasiado-larga";
  return null;
}

/** Texto corto para la lista de resultados y mensaje completo para quien intenta añadirlo. */
export const TEXTO_NO_ANADIBLE: Record<MotivoNoAnadible, { corto: string; mensaje: string }> = {
  "demasiado-larga": { corto: "Dura más de 10 min", mensaje: "Dura más de 10 minutos: no se puede añadir." },
  directo: { corto: "Es un directo", mensaje: "Los directos no se pueden añadir." },
};

/** FR-012: minutos de bloqueo tras sonar, entero de 0 a 240. Devuelve el número o null si no vale. */
export function validarMinutosBloqueo(valor: unknown): number | null {
  if (typeof valor === "string" && valor.trim() === "") return null;
  const minutos = Number(valor);
  return Number.isInteger(minutos) && minutos >= 0 && minutos <= BLOQUEO_MIN_MAX ? minutos : null;
}

export const MENSAJE_RANGO_BLOQUEO = `El bloqueo tras sonar tiene que estar entre 0 y ${BLOQUEO_MIN_MAX} minutos.`;

/**
 * FR-017: al soltar una canción arrastrada, entre qué dos canciones queda. `relevante`: la lista que cuenta,
 * en orden de llegada (toda la cola o, con el modo por estilos, solo las de su estilo). `bloque`: lo que se ve
 * en la cola (la misma lista o un bloque suyo) ya en el orden en que ha quedado tras soltar.
 * Si queda en un extremo del bloque, su vecina es la de la lista que va justo antes o después del bloque.
 */
export function vecinasAlSoltar(
  relevante: readonly string[],
  bloque: readonly string[],
  id: string,
): { despuesDe: string | null; antesDe: string | null } {
  const resto = relevante.filter((x) => x !== id);
  const k = bloque.indexOf(id);
  const anterior = k > 0 ? bloque[k - 1] : null;
  const siguiente = k !== -1 && k < bloque.length - 1 ? bloque[k + 1] : null;
  if (anterior && siguiente) return { despuesDe: anterior, antesDe: siguiente };
  if (anterior) return { despuesDe: anterior, antesDe: resto[resto.indexOf(anterior) + 1] ?? null };
  if (siguiente) {
    const j = resto.indexOf(siguiente);
    return { despuesDe: j > 0 ? resto[j - 1] : null, antesDe: siguiente };
  }
  return { despuesDe: null, antesDe: null };
}

/** La nueva position de una canción que va entre dos posiciones (null = no hay canción a ese lado). */
export function posicionEntre(despuesDe: number | null, antesDe: number | null): number | null {
  if (despuesDe !== null && antesDe !== null) return (despuesDe + antesDe) / 2;
  if (despuesDe !== null) return despuesDe + 1;
  if (antesDe !== null) return antesDe - 1;
  return null;
}

/**
 * Reordenar toda la cola (arrastrar un grupo de estilo, FR-026). `orden`: los ids en el orden nuevo; `actuales`: las
 * que esperan ahora, con su position. Si no son exactamente las mismas canciones (alguien añadió, quitó o empezó
 * a sonar una), null: la cola ha cambiado. Si coinciden, las position nuevas reutilizan las de ahora, de menor a mayor,
 * así las canciones que se añadan después siguen yendo al final.
 */
export function posicionesReordenadas(orden: unknown, actuales: readonly { id: string; position: number }[]): Map<string, number> | null {
  if (!Array.isArray(orden) || orden.length !== actuales.length) return null;
  const ids = new Set(actuales.map((c) => c.id));
  if (new Set(orden).size !== orden.length || !orden.every((id) => typeof id === "string" && ids.has(id))) return null;
  const posiciones = actuales.map((c) => c.position).sort((a, b) => a - b);
  return new Map((orden as string[]).map((id, i) => [id, posiciones[i]]));
}
