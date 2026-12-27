/**
 * Repartir turnos (FR-044, gdd/encargos/repartir-turnos.md): que nadie acapare la música.
 * Lógica pura; la usan el servidor (al activar y al añadir) y `ordenarPorBloques` (con estilos).
 * Las canciones sin autor (null) cuentan cada una como una persona distinta.
 */

export interface ConPersona {
  anadidaPor: string | null;
}

/** La ronda de cada canción (1 = la primera de su persona), en el orden de `cola`. */
function rondas(cola: readonly ConPersona[]): number[] {
  const cuenta = new Map<string, number>();
  return cola.map((c) => {
    if (c.anadidaPor === null) return 1;
    const n = (cuenta.get(c.anadidaPor) ?? 0) + 1;
    cuenta.set(c.anadidaPor, n);
    return n;
  });
}

/**
 * La cola por rondas: primero la primera canción de cada persona, luego la segunda de cada una, y así.
 * Dentro de cada ronda, en el orden de la cola; cada persona conserva el orden de las suyas. No cambia `cola`.
 */
export function ordenPorRondas<T extends ConPersona>(cola: readonly T[]): T[] {
  const r = rondas(cola);
  return cola
    .map((c, i) => ({ c, i, ronda: r[i] }))
    .sort((a, b) => a.ronda - b.ronda || a.i - b.i)
    .map((x) => x.c);
}

/**
 * Dónde va (0 a `cola.length`) una canción nueva de `anadidaPor`: si tiene k en la cola, es de la ronda k + 1 y va
 * justo detrás de la última canción cuya ronda sea k + 1 o menor. Solo inserta: lo arrastrado no se mueve.
 */
export function indiceAlAnadir(cola: readonly ConPersona[], anadidaPor: string): number {
  const r = rondas(cola);
  const ronda = cola.filter((c) => c.anadidaPor === anadidaPor).length + 1;
  for (let i = cola.length - 1; i >= 0; i--) if (r[i] <= ronda) return i + 1;
  return 0;
}
