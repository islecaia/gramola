import type { EstadoCancion } from "./tipos";

/**
 * Ranking (FR-051, gdd/encargos/ranking.md): quién pone más canciones. Top 3 en la franja de la pantalla grande
 * y la lista completa en Gestionar sala → Personas. Lógica pura.
 */

export const TOP_TELE = 3;
export const MEDALLAS = ["🥇", "🥈", "🥉"] as const;

/** Estados que cuentan: lo que se puso y no se quitó (también lo ya sonado o saltado). */
const CUENTAN: ReadonlySet<EstadoCancion> = new Set(["queued", "playing", "played", "skipped"]);

export interface PuestoRanking {
  id: string;
  alias: string;
  canciones: number;
}

/**
 * De más a menos canciones. Si empatan, va antes quien llegó antes a esa cifra (la fecha de su N-ésima canción);
 * si aún empatan, por alias. Sin las de Gramola (sin autor), ni las de quien está fuera o no está en `personas`.
 */
export function calcularRanking(
  canciones: readonly { anadidaPor: string | null; estado: EstadoCancion; anadidaEl: string }[],
  personas: readonly { id: string; alias: string; fuera: boolean }[],
): PuestoRanking[] {
  const dentro = new Map(personas.filter((p) => !p.fuera).map((p) => [p.id, p.alias]));
  const fechas = new Map<string, number[]>();
  for (const c of canciones) {
    if (c.anadidaPor === null || !dentro.has(c.anadidaPor) || !CUENTAN.has(c.estado)) continue;
    fechas.set(c.anadidaPor, [...(fechas.get(c.anadidaPor) ?? []), new Date(c.anadidaEl).getTime()]);
  }
  const filas = [...fechas].map(([id, f]) => {
    const orden = [...f].sort((a, b) => a - b);
    return { id, alias: dentro.get(id)!, canciones: orden.length, llego: orden[orden.length - 1] };
  });
  filas.sort((a, b) => b.canciones - a.canciones || a.llego - b.llego || a.alias.localeCompare(b.alias, "es"));
  return filas.map(({ id, alias, canciones: n }) => ({ id, alias, canciones: n }));
}

/** El top 3 sale en la tele con la franja y el ranking activos, y sin nombres ocultos. */
export function rankingEnTele(a: { mostrarFranja: boolean; mostrarRanking: boolean; nombresOcultos: boolean }): boolean {
  return a.mostrarFranja && a.mostrarRanking && !a.nombresOcultos;
}
