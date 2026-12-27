import type { SupabaseClient } from "@supabase/supabase-js";
import { detectarEstilo } from "./deteccion-estilo";
import { RECIENTES_PARA_TURNO, estiloReserva, ordenDeReproduccion, turnoActual, type Estilo } from "./estilos";
import { posicionEntre } from "./reglas-cola";
import { indiceAlAnadir, ordenPorRondas } from "./reparto";

/**
 * HU9 en el servidor: leer el modo por estilos de una sala y decidir qué canción suena después (FR-028).
 * La lógica de verdad está en `estilos.ts` (pura y con tests); aquí solo se leen los datos.
 */


export interface ModoEstilos {
  activo: boolean;
  tamanoBloque: number;
  estilos: Estilo[];
  /** FR-044: «Repartir turnos» (sin la migración 0014, false). */
  repartir: boolean;
}

export async function leerEstilos(db: SupabaseClient, salaId: string): Promise<Estilo[]> {
  const { data } = await db.from("styles").select("id, name, position, excluded").eq("room_id", salaId).order("position");
  return (data ?? []).map((f) => ({ id: f.id, nombre: f.name, posicion: f.position, excluido: Boolean(f.excluded) }));
}

export async function leerModoEstilos(db: SupabaseClient, salaId: string): Promise<ModoEstilos> {
  const [{ data: sala }, estilos] = await Promise.all([
    // «*»: sin la columna share_turns (migración 0014) la consulta no falla y el modo por estilos sigue igual.
    db.from("rooms").select("*").eq("id", salaId).maybeSingle(),
    leerEstilos(db, salaId),
  ]);
  return { activo: Boolean(sala?.style_mode), tamanoBloque: sala?.block_size ?? 5, estilos, repartir: sala?.share_turns === true };
}

/**
 * La primera canción que espera, según el modo de la sala: en orden de llegada (FR-008)
 * o, con el modo por estilos, la primera del siguiente bloque (FR-028). null si la cola está vacía.
 */
export async function primeraEnCola(db: SupabaseClient, salaId: string): Promise<string | null> {
  return (await ordenEnCola(db, salaId))[0] ?? null;
}

/** Los ids de las canciones que esperan, en el orden en que van a sonar (el mismo que ve la interfaz). */
export async function ordenEnCola(db: SupabaseClient, salaId: string): Promise<string[]> {
  const [modo, { data: cola }] = await Promise.all([
    leerModoEstilos(db, salaId),
    db.from("queue_items").select("id, style_id, added_by").eq("room_id", salaId).eq("status", "queued").order("position"),
  ]);
  if (!cola?.length) return [];
  if (!modo.activo || modo.estilos.length === 0) return cola.map((f) => f.id as string);

  // Cómo va el bloque en curso: la que suena (si hay) y luego las terminadas, de la más reciente a la más antigua.
  // Es el mismo dato que ve la interfaz (useCola), así la cola agrupada que se ve es la que suena.
  const [{ data: sonando }, { data: terminadas }] = await Promise.all([
    db.from("queue_items").select("style_id").eq("room_id", salaId).eq("status", "playing"),
    db
      .from("queue_items")
      .select("style_id")
      .eq("room_id", salaId)
      .in("status", ["played", "skipped"])
      .not("played_at", "is", null)
      .order("played_at", { ascending: false })
      .limit(RECIENTES_PARA_TURNO),
  ]);
  const recientes = [...(sonando ?? []), ...(terminadas ?? [])].map((f) => ({ estiloId: f.style_id as string | null }));
  const turno = turnoActual(recientes, modo.estilos, modo.tamanoBloque);
  const orden = ordenDeReproduccion(
    cola.map((f) => ({ id: f.id as string, estiloId: f.style_id as string | null, anadidaPor: f.added_by as string | null })),
    modo.estilos,
    modo.tamanoBloque,
    turno,
    modo.repartir,
  );
  return orden.map((c) => c.id);
}

/** Como mucho, cuántas canciones sin estilo se clasifican al activar el modo (iTunes admite ~20 por minuto). */
const MAX_A_CLASIFICAR = 15;

/**
 * Al activar el modo, las canciones que ya esperaban no tienen estilo: se detecta el de las primeras
 * y el resto va a «Otros» (se puede cambiar a mano, FR-029).
 */
export async function clasificarColaSinEstilo(db: SupabaseClient, salaId: string, estilos: Estilo[]) {
  const reserva = estiloReserva(estilos);
  if (!reserva) return;
  const { data: sinEstilo } = await db
    .from("queue_items")
    .select("id, youtube_id, title, channel")
    .eq("room_id", salaId)
    .eq("status", "queued")
    .is("style_id", null)
    .order("position");
  for (const [i, f] of (sinEstilo ?? []).entries()) {
    const estilo =
      i < MAX_A_CLASIFICAR
        ? (await detectarEstilo({ youtubeId: f.youtube_id, titulo: f.title, canal: f.channel }, estilos)).estilo
        : reserva;
    await db.from("queue_items").update({ style_id: (estilo ?? reserva).id }).eq("id", f.id).is("style_id", null);
  }
}

/**
 * FR-044: al activar «Repartir turnos», la cola que espera se reordena una vez por rondas. Reutiliza sus position,
 * de menor a mayor, como al arrastrar. La que suena no se toca.
 */
export async function repartirCola(db: SupabaseClient, salaId: string): Promise<boolean> {
  const { data, error } = await db.from("queue_items").select("id, position, added_by").eq("room_id", salaId).eq("status", "queued").order("position");
  if (error) return false;
  const cola = (data ?? []).map((f) => ({ id: f.id as string, position: f.position as number, anadidaPor: f.added_by as string | null }));
  const posiciones = cola.map((c) => c.position);
  const nuevas = ordenPorRondas(cola).map((c, i) => ({ id: c.id, position: posiciones[i], antes: c.position }));
  const cambios = nuevas.filter((c) => c.position !== c.antes);
  const resultados = await Promise.all(cambios.map((c) => db.from("queue_items").update({ position: c.position }).eq("id", c.id).eq("status", "queued")));
  return resultados.every((r) => !r.error);
}

/** FR-044: la position de una canción nueva de «participanteId» con el reparto activo: al final de su ronda. null = al final de la cola. */
export async function posicionRepartida(db: SupabaseClient, salaId: string, participanteId: string): Promise<number | null> {
  const { data, error } = await db.from("queue_items").select("position, added_by").eq("room_id", salaId).eq("status", "queued").order("position");
  if (error || !data?.length) return null;
  const i = indiceAlAnadir(data.map((f) => ({ anadidaPor: f.added_by as string | null })), participanteId);
  if (i >= data.length) return null;
  return posicionEntre(i > 0 ? (data[i - 1].position as number) : null, data[i].position as number);
}
