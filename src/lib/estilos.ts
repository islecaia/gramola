/**
 * HU9: modo por estilos. Lógica pura (sin base de datos), compartida por el servidor, que decide
 * qué suena después (FR-028), y por la interfaz, que enseña la cola agrupada por bloques.
 * Así lo que se ve y lo que suena no pueden dejar de coincidir.
 */

import { ordenPorRondas } from "./reparto";

/** El estilo de reserva: lo que se asigna si no se reconoce (FR-025b). No se puede borrar. */
export const ESTILO_OTROS = "Otros";

/** FR-027: canciones por bloque. */
export const BLOQUE_MIN = 1;
export const BLOQUE_MAX = 20;
export const BLOQUE_POR_DEFECTO = 5;

/** Cuántas canciones recientes se miran para saber cómo va el bloque en curso (las mismas que «Ya sonaron»). */
export const RECIENTES_PARA_TURNO = 50;

/** Límites de la lista de estilos de una sala (FR-026). */
export const MAX_ESTILOS = 12;
export const MAX_NOMBRE_ESTILO = 30;

export interface Estilo {
  id: string;
  nombre: string;
  /** Posición en la lista de estilos de la sala (0 = el primero). Solo ordena la lista y da el color. */
  posicion: number;
  /** FR-031: estilo no admitido en la sala; sus canciones no entran en la cola. */
  excluido?: boolean;
}

/** Lo mínimo que hace falta de una canción para ordenarla. Las de la cola, en orden de llegada. */
export interface ConEstilo {
  estiloId: string | null;
}

/** Cómo va el bloque en curso: su estilo y cuántas de ese bloque ya sonaron. */
export interface Turno {
  estiloId: string;
  /** 0 = el bloque de ese estilo ya está completo y toca otro estilo. */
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

/** El estilo «Otros» de la sala (o el último de la lista si no estuviera). */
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
 * FR-026: valida la lista de estilos que manda la interfaz (en su orden).
 * Cada estilo trae su id si ya existía. Devuelve la lista limpia o el motivo del error.
 */
export function validarListaEstilos(
  valor: unknown,
): { ok: true; estilos: { id: string | null; nombre: string; excluido: boolean }[] } | { ok: false; mensaje: string } {
  if (!Array.isArray(valor) || valor.length === 0) return { ok: false, mensaje: "La sala necesita al menos un estilo." };
  if (valor.length > MAX_ESTILOS) return { ok: false, mensaje: `Como mucho ${MAX_ESTILOS} estilos.` };
  const estilos: { id: string | null; nombre: string; excluido: boolean }[] = [];
  const vistos = new Set<string>();
  for (const item of valor) {
    const crudo = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const nombre = typeof crudo.nombre === "string" ? crudo.nombre.replace(/\s+/g, " ").trim() : "";
    if (!nombre) return { ok: false, mensaje: "Cada estilo necesita un nombre." };
    if (nombre.length > MAX_NOMBRE_ESTILO) return { ok: false, mensaje: `El nombre de un estilo no puede pasar de ${MAX_NOMBRE_ESTILO} letras.` };
    const clave = normalizarNombre(nombre);
    if (vistos.has(clave)) return { ok: false, mensaje: `«${nombre}» está repetido.` };
    vistos.add(clave);
    const excluido = crudo.excluido === true;
    if (excluido && clave === normalizarNombre(ESTILO_OTROS))
      return { ok: false, mensaje: `«${ESTILO_OTROS}» no se puede marcar como no admitido: es donde van las canciones que no se reconocen.` };
    estilos.push({ id: typeof crudo.id === "string" && crudo.id ? crudo.id : null, nombre, excluido });
  }
  if (!vistos.has(normalizarNombre(ESTILO_OTROS)))
    return { ok: false, mensaje: `«${ESTILO_OTROS}» no se puede quitar: es donde van las canciones que no se reconocen.` };
  return { ok: true, estilos };
}

/**
 * Cómo va el bloque en curso, mirando lo último que sonó (FR-028).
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
 * FR-028: ordena la cola en bloques de `tamanoBloque` canciones del mismo estilo. `cola` va en el orden de la cola
 * (de llegada, o como la hayan reordenado). El primer bloque es del estilo de la primera canción; al acabar un bloque
 * (o si a su estilo no le quedan canciones) se pasa al estilo de la siguiente canción de la cola que sea de otro estilo.
 * Si solo quedan canciones del mismo estilo, sigue con ellas. Dentro de cada bloque, en el orden de la cola.
 * Si hay `turno`, primero se completa el bloque en curso. Las canciones sin estilo o con un estilo que ya no existe
 * cuentan como «Otros».
 * FR-044: con `repartir`, cada bloque coge primero una canción de cada persona distinta de ese estilo (por rondas)
 * y solo después repite persona; las elegidas siguen en el orden de la cola, así lo arrastrado dentro del bloque se queda.
 */
export function ordenarPorBloques<T extends ConEstilo & { anadidaPor?: string | null }>(
  cola: readonly T[],
  estilos: readonly Estilo[],
  tamanoBloque: number,
  turno: Turno | null,
  repartir = false,
): Bloque<T>[] {
  if (estilos.length === 0) return cola.length ? [{ estiloId: "", canciones: [...cola] }] : [];
  const n = Math.max(1, Math.floor(tamanoBloque));
  const reserva = estiloReserva(estilos)!.id;
  const existe = new Set(estilos.map((e) => e.id));
  const pendientes = cola.map((c) => ({ c, estilo: c.estiloId && existe.has(c.estiloId) ? c.estiloId : reserva }));

  const bloques: Bloque<T>[] = [];
  /** Saca de `pendientes` hasta `cuantas` canciones de un estilo, en orden, como un bloque. */
  const sacar = (estilo: string, cuantas: number) => {
    const delEstilo = pendientes.filter((p) => p.estilo === estilo);
    const elegidas = new Set(
      (repartir ? ordenPorRondas(delEstilo.map((p) => ({ p, anadidaPor: p.c.anadidaPor ?? null }))).map((x) => x.p) : delEstilo).slice(0, cuantas),
    );
    const canciones = pendientes.filter((p) => elegidas.has(p)).map((p) => p.c);
    for (let i = pendientes.length - 1; i >= 0; i--) if (elegidas.has(pendientes[i])) pendientes.splice(i, 1);
    if (canciones.length) bloques.push({ estiloId: estilo, canciones });
  };

  let ultimo: string | null = null;
  if (turno && existe.has(turno.estiloId)) {
    // Escenario 4: si le quedan menos que el resto del bloque, suenan las que tenga y se pasa a otro estilo.
    if (turno.enBloque > 0) sacar(turno.estiloId, n - turno.enBloque);
    ultimo = turno.estiloId;
  }
  while (pendientes.length > 0) {
    const siguiente = pendientes.find((p) => p.estilo !== ultimo) ?? pendientes[0];
    sacar(siguiente.estilo, n);
    ultimo = siguiente.estilo;
  }
  return bloques;
}

/** FR-031: si el estilo detectado no se admite en la sala, el aviso para quien quería añadirla; si no, null. */
export function avisoEstiloNoAdmitido(estilo: Estilo | null | undefined): string | null {
  return estilo?.excluido ? `En esta sala no se admite ${estilo.nombre}.` : null;
}

/**
 * FR-031: de la lista que se va a guardar, los estilos que pasan a no admitidos y tienen canciones esperando
 * (saldrán de la cola al guardar), para avisar antes.
 */
export function estilosQueSalenDeLaCola(
  lista: readonly { id: string | null; nombre: string; excluido: boolean }[],
  estilos: readonly Estilo[],
  cola: readonly ConEstilo[],
): { id: string; nombre: string }[] {
  return lista.flatMap((e) =>
    e.excluido && e.id && !estilos.find((x) => x.id === e.id)?.excluido && cola.some((c) => c.estiloId === e.id)
      ? [{ id: e.id, nombre: e.nombre }]
      : [],
  );
}

/** La cola en el orden en que va a sonar, como lista plana. */
export function ordenDeReproduccion<T extends ConEstilo & { anadidaPor?: string | null }>(
  cola: readonly T[],
  estilos: readonly Estilo[],
  tamanoBloque: number,
  turno: Turno | null,
  repartir = false,
): T[] {
  return ordenarPorBloques(cola, estilos, tamanoBloque, turno, repartir).flatMap((b) => b.canciones);
}

/** Colores de los estilos (pantalla 6 del diseño), por posición en la lista de la sala. */
const COLORES = ["#FF6B93", "#6B9BFF", "#FFB066", "#5FD39A", "#B48CFF", "#FFD166", "#5CD6E8", "#FF8A65"];
const COLOR_OTROS = "#9A95A6";

export function colorEstilo(estilo: Estilo | undefined): string {
  if (!estilo) return COLOR_OTROS;
  if (normalizarNombre(estilo.nombre) === normalizarNombre(ESTILO_OTROS)) return COLOR_OTROS;
  return COLORES[estilo.posicion % COLORES.length];
}

/**
 * Arrastrar un grupo de estilo en la cola (FR-026). `bloques`: la cola tal como se ve; `grupos`: los índices de los
 * bloques que se pueden mover, en el orden en que han quedado tras soltar. Devuelve la cola entera en el orden nuevo:
 * un bloque a medias del turno (si lo hay) delante, luego los grupos movidos y después el resto, en su orden.
 * Guardando ese orden en la cola, `ordenarPorBloques` vuelve a dar esos mismos grupos en ese orden.
 */
export function colaTrasMoverGrupos<T>(bloques: readonly Bloque<T>[], grupos: readonly number[], fijoDelante: boolean): T[] {
  const movidos = new Set(grupos);
  const delante = fijoDelante && bloques.length > 0 && !movidos.has(0) ? [bloques[0]] : [];
  const resto = bloques.filter((b, i) => !movidos.has(i) && !(delante.length && i === 0));
  return [...delante, ...grupos.map((i) => bloques[i]), ...resto].flatMap((b) => b.canciones);
}
