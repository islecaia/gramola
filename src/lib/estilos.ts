/**
 * HU9: modo por estilos. Lógica pura (sin base de datos), compartida por el servidor, que decide
 * qué suena después (FR-028), y por la interfaz, que enseña la cola agrupada por bloques.
 * Así lo que se ve y lo que suena no pueden dejar de coincidir.
 */

/** El estilo de reserva: lo que se asigna si no se reconoce (FR-025b). No se puede borrar. */
export const ESTILO_OTROS = "Otros";

/** FR-027: canciones por bloque. */
export const BLOQUE_MIN = 1;
export const BLOQUE_MAX = 20;
export const BLOQUE_POR_DEFECTO = 5;

/** Cuántas canciones recientes se miran para saber por dónde va la rotación (las mismas que «Ya sonaron»). */
export const RECIENTES_PARA_TURNO = 50;

/** Límites de la lista de estilos de una sala (FR-026). */
export const MAX_ESTILOS = 12;
export const MAX_NOMBRE_ESTILO = 30;

export interface Estilo {
  id: string;
  nombre: string;
  /** Posición en la rotación (0 = el primero). */
  posicion: number;
}

/** Lo mínimo que hace falta de una canción para ordenarla. Las de la cola, en orden de llegada. */
export interface ConEstilo {
  estiloId: string | null;
}

/** En qué punto de la rotación está la sala: el estilo del bloque actual y cuántas de ese bloque ya sonaron. */
export interface Turno {
  estiloId: string;
  /** 0 = el bloque de ese estilo ya está completo y toca el siguiente estilo. */
  enBloque: number;
}

export interface Bloque<T> {
  estiloId: string;
  canciones: T[];
}

/** Normaliza un nombre para compararlo: minúsculas, sin tildes ni espacios sobrantes. */
export function normalizarNombre(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function ordenarEstilos(estilos: readonly Estilo[]): Estilo[] {
  return [...estilos].sort((a, b) => a.posicion - b.posicion);
}

/** El estilo «Otros» de la sala (o el último de la rotación si no estuviera). */
export function estiloReserva(estilos: readonly Estilo[]): Estilo | null {
  const orden = ordenarEstilos(estilos);
  return orden.find((e) => normalizarNombre(e.nombre) === normalizarNombre(ESTILO_OTROS)) ?? orden.at(-1) ?? null;
}

/** FR-027: tamaño de bloque, entero de 1 a 20. Devuelve el número o null si no vale. */
export function validarTamanoBloque(valor: unknown): number | null {
  if (typeof valor === "string" && valor.trim() === "") return null;
  const n = Number(valor);
  return Number.isInteger(n) && n >= BLOQUE_MIN && n <= BLOQUE_MAX ? n : null;
}

export const MENSAJE_RANGO_BLOQUE = `Las canciones por bloque tienen que estar entre ${BLOQUE_MIN} y ${BLOQUE_MAX}.`;

/**
 * FR-026: valida la lista de estilos que manda la interfaz (en el orden de rotación).
 * Cada estilo trae su id si ya existía. Devuelve la lista limpia o el motivo del error.
 */
export function validarListaEstilos(
  valor: unknown,
): { ok: true; estilos: { id: string | null; nombre: string }[] } | { ok: false; mensaje: string } {
  if (!Array.isArray(valor) || valor.length === 0) return { ok: false, mensaje: "La sala necesita al menos un estilo." };
  if (valor.length > MAX_ESTILOS) return { ok: false, mensaje: `Como mucho ${MAX_ESTILOS} estilos.` };
  const estilos: { id: string | null; nombre: string }[] = [];
  const vistos = new Set<string>();
  for (const item of valor) {
    const crudo = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const nombre = typeof crudo.nombre === "string" ? crudo.nombre.replace(/\s+/g, " ").trim() : "";
    if (!nombre) return { ok: false, mensaje: "Cada estilo necesita un nombre." };
    if (nombre.length > MAX_NOMBRE_ESTILO) return { ok: false, mensaje: `El nombre de un estilo no puede pasar de ${MAX_NOMBRE_ESTILO} letras.` };
    const clave = normalizarNombre(nombre);
    if (vistos.has(clave)) return { ok: false, mensaje: `«${nombre}» está repetido.` };
    vistos.add(clave);
    estilos.push({ id: typeof crudo.id === "string" && crudo.id ? crudo.id : null, nombre });
  }
  if (!vistos.has(normalizarNombre(ESTILO_OTROS)))
    return { ok: false, mensaje: `«${ESTILO_OTROS}» no se puede quitar: es donde van las canciones que no se reconocen.` };
  return { ok: true, estilos };
}

/**
 * Dónde está la rotación, mirando lo último que sonó (FR-028).
 * `recientes`: la que suena (si hay) y luego las sonadas o saltadas, de la más reciente a la más antigua.
 * Las seguidas del mismo estilo forman el bloque en curso; una sin estilo (de antes de activar el modo) corta.
 */
export function turnoActual(recientes: readonly ConEstilo[], estilos: readonly Estilo[], tamanoBloque: number): Turno | null {
  const primera = recientes[0];
  if (!primera?.estiloId || !estilos.some((e) => e.id === primera.estiloId)) return null;
  let seguidas = 0;
  for (const c of recientes) {
    if (c.estiloId !== primera.estiloId) break;
    seguidas++;
  }
  return { estiloId: primera.estiloId, enBloque: seguidas % Math.max(1, tamanoBloque) };
}

/**
 * FR-028: ordena la cola en bloques de `tamanoBloque` canciones por estilo, en el orden de rotación,
 * en orden de llegada dentro de cada estilo, saltando estilos vacíos y volviendo al primero tras el último.
 * `cola` va en orden de llegada. Si hay `turno`, primero se completa el bloque en curso y se sigue por el estilo siguiente.
 * Las canciones sin estilo o con un estilo que ya no existe van a «Otros».
 */
export function ordenarPorBloques<T extends ConEstilo>(
  cola: readonly T[],
  estilos: readonly Estilo[],
  tamanoBloque: number,
  turno: Turno | null,
): Bloque<T>[] {
  const orden = ordenarEstilos(estilos);
  if (orden.length === 0) return cola.length ? [{ estiloId: "", canciones: [...cola] }] : [];
  const n = Math.max(1, Math.floor(tamanoBloque));
  const reserva = estiloReserva(orden)!.id;

  const pendientes = new Map<string, T[]>(orden.map((e) => [e.id, []]));
  for (const c of cola) {
    const lista = (c.estiloId && pendientes.get(c.estiloId)) || pendientes.get(reserva)!;
    lista.push(c);
  }

  const bloques: Bloque<T>[] = [];
  let quedan = cola.length;
  let i = 0;
  const iTurno = turno ? orden.findIndex((e) => e.id === turno.estiloId) : -1;
  if (turno && iTurno !== -1) {
    const lista = pendientes.get(turno.estiloId)!;
    if (turno.enBloque > 0 && lista.length > 0) {
      // Escenario 4: si le quedan menos que el resto del bloque, suenan las que tenga y se pasa al siguiente.
      const canciones = lista.splice(0, n - turno.enBloque);
      bloques.push({ estiloId: turno.estiloId, canciones });
      quedan -= canciones.length;
    }
    i = iTurno + 1;
  }

  while (quedan > 0) {
    const estilo = orden[i % orden.length];
    const lista = pendientes.get(estilo.id)!;
    if (lista.length > 0) {
      const canciones = lista.splice(0, n);
      bloques.push({ estiloId: estilo.id, canciones });
      quedan -= canciones.length;
    }
    i++;
  }
  return bloques;
}

/** La cola en el orden en que va a sonar, como lista plana. */
export function ordenDeReproduccion<T extends ConEstilo>(
  cola: readonly T[],
  estilos: readonly Estilo[],
  tamanoBloque: number,
  turno: Turno | null,
): T[] {
  return ordenarPorBloques(cola, estilos, tamanoBloque, turno).flatMap((b) => b.canciones);
}

/** Colores de los estilos (pantalla 6 del diseño), por posición en la rotación. */
const COLORES = ["#FF6B93", "#6B9BFF", "#FFB066", "#5FD39A", "#B48CFF", "#FFD166", "#5CD6E8", "#FF8A65"];
const COLOR_OTROS = "#9A95A6";

export function colorEstilo(estilo: Estilo | undefined): string {
  if (!estilo) return COLOR_OTROS;
  if (normalizarNombre(estilo.nombre) === normalizarNombre(ESTILO_OTROS)) return COLOR_OTROS;
  return COLORES[estilo.posicion % COLORES.length];
}

/**
 * Arrastrar un grupo de estilo en la cola (FR-026). `ordenVisible`: los estilos de los grupos que se pueden mover,
 * en el orden en que han quedado tras soltar. Devuelve la nueva rotación (con posiciones 0, 1, 2…) para que la cola
 * se vea en ese orden: como la cola empieza justo después del estilo del turno (FR-028), ese estilo va detrás de
 * los movidos, y después los estilos sin canciones, en su orden de antes.
 */
export function rotacionTrasMoverGrupos(
  estilos: readonly Estilo[],
  ordenVisible: readonly string[],
  estiloTurno: string | null,
): Estilo[] {
  const orden = ordenarEstilos(estilos);
  const porId = new Map(orden.map((e) => [e.id, e]));
  const ids = ordenVisible.filter((id) => porId.has(id) && id !== estiloTurno);
  if (estiloTurno && porId.has(estiloTurno)) ids.push(estiloTurno);
  for (const e of orden) if (!ids.includes(e.id)) ids.push(e.id);
  return ids.map((id, posicion) => ({ ...porId.get(id)!, posicion }));
}
