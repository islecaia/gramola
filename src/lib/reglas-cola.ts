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

/** FR-017: hacia dónde se mueve una canción de la cola. */
export type Direccion = "subir" | "bajar";

/**
 * FR-017: con qué canción se intercambia la posición `id` al subirla o bajarla.
 * `cola` va en orden de llegada (position). Con el modo por estilos (`porEstilo`), se mueve dentro de su estilo:
 * el vecino es la anterior o siguiente del mismo estilo, que es el orden que cuenta dentro de los bloques (FR-028).
 * Devuelve el id del vecino, o null si ya está en el extremo.
 */
export function vecinoAlMover(
  cola: readonly { id: string; estiloId: string | null }[],
  id: string,
  direccion: Direccion,
  porEstilo: boolean,
): string | null {
  const i = cola.findIndex((c) => c.id === id);
  if (i === -1) return null;
  const paso = direccion === "subir" ? -1 : 1;
  for (let j = i + paso; j >= 0 && j < cola.length; j += paso) {
    if (!porEstilo || cola[j].estiloId === cola[i].estiloId) return cola[j].id;
  }
  return null;
}
