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
