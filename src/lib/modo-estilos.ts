import type { SupabaseClient } from "@supabase/supabase-js";
import { detectarEstilo } from "./deteccion-estilo";
import { RECIENTES_PARA_TURNO, estiloReserva, ordenDeReproduccion, turnoActual, type Estilo } from "./estilos";

/**
 * HU9 en el servidor: leer el modo por estilos de una sala y decidir qué canción suena después (FR-028).
 * La lógica de verdad está en `estilos.ts` (pura y con tests); aquí solo se leen los datos.
 */


export interface ModoEstilos {
  activo: boolean;
  tamanoBloque: number;
  estilos: Estilo[];
}

export async function leerEstilos(db: SupabaseClient, salaId: string): Promise<Estilo[]> {
  const { data } = await db.from("styles").select("id, name, position, excluded").eq("room_id", salaId).order("position");
  return (data ?? []).map((f) => ({ id: f.id, nombre: f.name, posicion: f.position, excluido: Boolean(f.excluded) }));
}

export async function leerModoEstilos(db: SupabaseClient, salaId: string): Promise<ModoEstilos> {
  const [{ data: sala }, estilos] = await Promise.all([
    db.from("rooms").select("style_mode, block_size").eq("id", salaId).maybeSingle(),
    leerEstilos(db, salaId),
  ]);
  return { activo: Boolean(sala?.style_mode), tamanoBloque: sala?.block_size ?? 5, estilos };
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
    db.from("queue_items").select("id, style_id").eq("room_id", salaId).eq("status", "queued").order("position"),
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
    cola.map((f) => ({ id: f.id as string, estiloId: f.style_id as string | null })),
    modo.estilos,
    modo.tamanoBloque,
    turno,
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
