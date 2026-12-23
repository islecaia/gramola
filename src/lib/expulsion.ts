/**
 * HU12 / FR-032: expulsar a alguien de la sala un tiempo o sin límite. Lógica pura, con tests;
 * la usan las rutas API (que deciden) y la interfaz (que enseña el aviso).
 */

/** Las duraciones que se ofrecen, en minutos; null = sin límite. */
export const DURACIONES_EXPULSION: readonly (number | null)[] = [15, 60, null];

export const NOMBRE_DURACION = (minutos: number | null) =>
  minutos === null
    ? "Sin límite"
    : minutos === 60
      ? "1 hora"
      : `${minutos} min`;

/** Valida la duración que manda la interfaz: un número de los ofrecidos o null (sin límite). */
export function validarDuracionExpulsion(
  valor: unknown,
): { ok: true; minutos: number | null } | { ok: false } {
  if (valor === null) return { ok: true, minutos: null };
  return typeof valor === "number" && DURACIONES_EXPULSION.includes(valor)
    ? { ok: true, minutos: valor }
    : { ok: false };
}

/** Hasta cuándo dura una expulsión que empieza `ahora` (ISO), o null si es sin límite. */
export function finExpulsion(
  ahora: number,
  minutos: number | null,
): string | null {
  return minutos === null
    ? null
    : new Date(ahora + minutos * 60_000).toISOString();
}

export interface DatosExpulsion {
  expelled_at: string | null;
  expelled_until: string | null;
}

/**
 * Si la expulsión sigue en vigor: `{ hasta }` (ISO, o null si es sin límite). Si no está expulsado o ya pasó el
 * tiempo, null.
 */
export function expulsionVigente(
  fila: DatosExpulsion,
  ahora: number,
): { hasta: string | null } | null {
  if (!fila.expelled_at) return null;
  if (fila.expelled_until && new Date(fila.expelled_until).getTime() <= ahora)
    return null;
  return { hasta: fila.expelled_until };
}

/** Texto para quien ha sido expulsado (lo ve en su pantalla y en la respuesta de la API). */
export function textoExpulsion(hasta: string | null, ahora: number): string {
  if (hasta === null) return "Un administrador te ha sacado de esta sala.";
  const minutos = Math.max(
    1,
    Math.ceil((new Date(hasta).getTime() - ahora) / 60_000),
  );
  return `Un administrador te ha sacado de esta sala. Podrás volver a entrar en ${minutos === 1 ? "1 minuto" : `${minutos} minutos`}.`;
}

/** Si un participante de la lista está fuera de la sala ahora (expulsión en vigor). */
export function estaFuera(
  p: { expulsadoEl: string | null; expulsadoHasta: string | null },
  ahora: number,
): boolean {
  return (
    expulsionVigente(
      { expelled_at: p.expulsadoEl, expelled_until: p.expulsadoHasta },
      ahora,
    ) !== null
  );
}
