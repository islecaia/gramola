/**
 * HU14 / FR-035: exportar la lista de una sala (Excel .csv o copia .json) e importar una copia en otra sala.
 * Lógica pura, con tests: la usan la interfaz (exportar, leer el archivo) y la ruta de importar (qué entra y qué no).
 */
import { normalizarNombre, type Estilo } from "./estilos";
import { motivoNoAnadible } from "./reglas-cola";
import type { BloqueoSonada } from "./bloqueo";

export type ParteLista = "todo" | "cola" | "sonadas";
export type ListaCancion = "sonando" | "cola" | "sonada";

/** Una canción tal como se exporta: lo mismo va al .csv y al .json. */
export interface CancionExportada {
  lista: ListaCancion;
  youtubeId: string;
  titulo: string;
  canal: string;
  duracionS: number;
  /** Nombre del estilo, o null si no tiene. */
  estilo: string | null;
  /** Alias de quien la puso. */
  puestaPor: string | null;
  /** Sonando y cola: cuándo se añadió; ya sonada: cuándo sonó (ISO). */
  fecha: string | null;
}

export const VERSION_COPIA = 1;
export const MAX_IMPORTAR = 200;

export interface CopiaSala {
  gramola: number;
  sala: { codigo: string; nombre: string };
  exportada: string;
  canciones: CancionExportada[];
}

const NOMBRE_LISTA: Record<ListaCancion, string> = { sonando: "Sonando", cola: "Cola", sonada: "Ya sonó" };

/** Qué canciones salen según lo elegido, en el orden de la sala: la que suena, la cola en orden y las que ya sonaron. */
export function cancionesDeParte(
  parte: ParteLista,
  todas: { sonando: CancionExportada | null; cola: CancionExportada[]; sonadas: CancionExportada[] },
): CancionExportada[] {
  const cola = [...(todas.sonando ? [todas.sonando] : []), ...todas.cola];
  if (parte === "cola") return cola;
  if (parte === "sonadas") return todas.sonadas;
  return [...cola, ...todas.sonadas];
}

/** «16/12/2026 21:35», en hora de Madrid. */
export function fechaExcel(iso: string | null): string {
  if (!iso) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Un campo del .csv: entre comillas si lleva «;», comillas o saltos de línea (las comillas se doblan). */
function campo(valor: string): string {
  // Evita que Excel tome como fórmula un texto que empieza por = + - @.
  const seguro = /^[=+\-@]/.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/**
 * El .csv para Excel: separado por punto y coma, UTF-8 con BOM (para que Excel lea bien las tildes),
 * saltos de línea CRLF y una fila de cabecera.
 */
export function aCsv(canciones: readonly CancionExportada[]): string {
  const filas = [
    ["Lista", "Título", "Artista o canal", "Enlace", "Estilo", "Puesta por", "Fecha"],
    ...canciones.map((c) => [
      NOMBRE_LISTA[c.lista],
      c.titulo,
      c.canal,
      `https://www.youtube.com/watch?v=${c.youtubeId}`,
      c.estilo ?? "Otros",
      c.puestaPor ?? "",
      fechaExcel(c.fecha),
    ]),
  ];
  return "\uFEFF" + filas.map((f) => f.map(campo).join(";")).join("\r\n") + "\r\n";
}

export function aJson(sala: { codigo: string; nombre: string }, canciones: readonly CancionExportada[], ahora: Date): string {
  const copia: CopiaSala = { gramola: VERSION_COPIA, sala, exportada: ahora.toISOString(), canciones: [...canciones] };
  return JSON.stringify(copia, null, 2);
}

/** «gramola-ABCDEF-2026-12-24.csv» (fecha de Madrid). */
export function nombreArchivo(codigo: string, ahora: Date, extension: "csv" | "json"): string {
  const [d, m, a] = fechaExcel(ahora.toISOString()).split(" ")[0].split("/");
  return `gramola-${codigo}-${a}-${m}-${d}.${extension}`;
}

const ID_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Canción de una copia, ya comprobada, lista para importar. */
export interface CancionImportable {
  lista: ListaCancion;
  youtubeId: string;
  titulo: string;
  canal: string;
  duracionS: number;
  estilo: string | null;
}

/**
 * Lee una copia (.json). Entiende las de esta app y las de GramolaILC (`app: "GramolaILC"`: `videoId`, `title`,
 * `channel`, `style`, sin duración). Devuelve las canciones válidas y cuántas no se entendieron, o un error si no es
 * una copia. Sin duración, se guarda 0 («desconocida») y la ruta de importar la pide a YouTube.
 */
export function leerCopia(contenido: unknown): { ok: true; canciones: CancionImportable[]; malas: number } | { ok: false; error: string } {
  const datos = contenido as Record<string, unknown> | null;
  const propia = Boolean(datos) && typeof datos === "object" && datos!.gramola === VERSION_COPIA;
  const ilc = Boolean(datos) && typeof datos === "object" && datos!.app === "GramolaILC" && datos!.version === 1;
  if (!(propia || ilc) || !Array.isArray(datos!.canciones))
    return { ok: false, error: "Ese archivo no es una copia de una sala de GramolaIsleca." };
  const canciones: CancionImportable[] = [];
  let malas = 0;
  for (const c of datos!.canciones as unknown[]) {
    const f = (c ?? {}) as Record<string, unknown>;
    const lista = f.lista === "sonando" || f.lista === "cola" || f.lista === "sonada" ? f.lista : null;
    const id = propia ? f.youtubeId : f.videoId;
    const youtubeId = typeof id === "string" && ID_YOUTUBE.test(id) ? id : null;
    const titulo = texto(propia ? f.titulo : f.title, 200);
    const duracion = propia ? f.duracionS : 0;
    const duracionS = typeof duracion === "number" && Number.isInteger(duracion) && duracion >= 0 ? duracion : null;
    if (!lista || !youtubeId || !titulo || duracionS === null) {
      malas++;
      continue;
    }
    canciones.push({
      lista,
      youtubeId,
      titulo,
      canal: texto(propia ? f.canal : f.channel, 100),
      duracionS,
      estilo: texto(propia ? f.estilo : f.style, 40) || null,
    });
  }
  return { ok: true, canciones, malas };
}

/** Qué entra y qué no al importar, con el motivo de cada una que se salta. */
export interface PlanImportacion {
  anadir: (CancionImportable & { estiloId: string | null })[];
  saltadas: { titulo: string; motivo: string }[];
}

/**
 * Las reglas de siempre, en el orden del archivo: no entra lo que ya está sonando o en la cola (ni repetida en el
 * archivo), lo que sigue bloqueado tras sonar, lo de un estilo no admitido ni lo que pasa de la duración máxima de la sala.
 * El estilo se busca por nombre en esta sala; si no existe, va a «Otros» (`reserva`).
 */
export function planImportacion(
  canciones: readonly CancionImportable[],
  sala: {
    yaEnCola: ReadonlySet<string>;
    /** FR-021: duración máxima de la sala en minutos; null o sin dar = sin límite. */
    maxMin?: number | null;
    /** Vídeos que YouTube dice que ya no existen (si se ha podido preguntar). */
    noDisponibles?: ReadonlySet<string>;
    bloqueos: ReadonlyMap<string, BloqueoSonada>;
    estilos: readonly Estilo[];
    reserva: Estilo | null;
  },
): PlanImportacion {
  const plan: PlanImportacion = { anadir: [], saltadas: [] };
  const vistas = new Set<string>();
  for (const c of canciones) {
    const saltar = (motivo: string) => plan.saltadas.push({ titulo: c.titulo, motivo });
    if (sala.yaEnCola.has(c.youtubeId)) saltar("ya está en la cola");
    else if (vistas.has(c.youtubeId)) saltar("repetida en el archivo");
    else if (motivoNoAnadible(c.duracionS, sala.maxMin ?? null) === "demasiado-larga") saltar(`dura más de ${sala.maxMin} minutos`);
    else if (sala.noDisponibles?.has(c.youtubeId)) saltar("ya no está en YouTube");
    else if (sala.bloqueos.has(c.youtubeId)) saltar("ya sonó y sigue bloqueada");
    else {
      const estilo = c.estilo ? sala.estilos.find((e) => normalizarNombre(e.nombre) === normalizarNombre(c.estilo!)) : undefined;
      if (estilo?.excluido) saltar(`en esta sala no se admite ${estilo.nombre}`);
      else plan.anadir.push({ ...c, estiloId: (estilo ?? sala.reserva)?.id ?? null });
    }
    vistas.add(c.youtubeId);
  }
  return plan;
}
