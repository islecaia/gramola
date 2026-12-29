/** FR-054: «Tus salas», las salas con sesión guardada en este dispositivo. Lógica pura, sin localStorage. */

/** Prefijo de las claves con que `sesion.ts` guarda cada sesión: `gramola:sala:<código>`. */
export const PREFIJO_SESION = "gramola:sala:";

export interface SalaRecordada {
  codigo: string;
  nombre: string;
  alias: string;
  guardadaEl: string | null;
}

/** Lee una sesión guardada; null si no lo es (sin token o sin alias, o JSON roto). */
function leer(codigo: string, valor: string | null): SalaRecordada | null {
  if (valor === null) return null;
  let datos: unknown;
  try {
    datos = JSON.parse(valor);
  } catch {
    return null;
  }
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const s = datos as { token?: unknown; participante?: { alias?: unknown } | null; sala?: { nombre?: unknown } | null; guardadaEl?: unknown };
  if (typeof s.token !== "string" || !s.token) return null;
  const alias = s.participante && typeof s.participante === "object" ? s.participante.alias : undefined;
  if (typeof alias !== "string" || !alias) return null;
  const nombre = s.sala && typeof s.sala === "object" && typeof s.sala.nombre === "string" && s.sala.nombre ? s.sala.nombre : codigo;
  const guardadaEl = typeof s.guardadaEl === "string" && s.guardadaEl ? s.guardadaEl : null;
  return { codigo, nombre, alias, guardadaEl };
}

/**
 * Las salas guardadas, a partir de pares [clave, valor] como los de localStorage: solo las claves
 * `gramola:sala:*` con una sesión válida. La más reciente primero; las que no tienen fecha, al final por código.
 */
export function salasRecordadas(entradas: readonly (readonly [clave: string, valor: string | null])[]): SalaRecordada[] {
  const salas: SalaRecordada[] = [];
  for (const [clave, valor] of entradas) {
    if (!clave.startsWith(PREFIJO_SESION)) continue;
    const codigo = clave.slice(PREFIJO_SESION.length);
    if (!codigo) continue;
    const sala = leer(codigo, valor);
    if (sala) salas.push(sala);
  }
  return salas.sort((a, b) => {
    if (a.guardadaEl && b.guardadaEl) {
      const diferencia = new Date(b.guardadaEl).getTime() - new Date(a.guardadaEl).getTime();
      if (diferencia !== 0) return diferencia;
    } else if (a.guardadaEl) return -1;
    else if (b.guardadaEl) return 1;
    return a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0;
  });
}
