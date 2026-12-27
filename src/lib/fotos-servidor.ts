import type { SupabaseClient } from "@supabase/supabase-js";
import type { Foto } from "./fotos";
import { CADUCIDAD_SALA_MS } from "./tipos";

/**
 * Fotos de la fiesta (FR-041), lado del servidor: el bucket privado y la limpieza al terminar la sala.
 * Solo para rutas API (usa la clave de servicio).
 */

/** Bucket privado de Supabase Storage (migración 0011). */
export const BUCKET_FOTOS = "fotos";

/** Cuánto duran los enlaces firmados para ver y descargar las fotos. */
export const CADUCIDAD_ENLACE_S = 60 * 60;

interface FilaFoto {
  id: string;
  participant_id: string | null;
  path: string;
  thumb_path: string;
  created_at: string;
  participants: { alias: string } | null;
}

/**
 * Las fotos de la sala, de la más nueva a la más antigua, con enlaces firmados que caducan.
 * null si la tabla o el bucket aún no existen (migración 0011 sin aplicar).
 */
export async function fotosDeSala(db: SupabaseClient, salaId: string): Promise<Foto[] | null> {
  const { data, error } = await db
    .from("room_photos")
    .select("id, participant_id, path, thumb_path, created_at, participants(alias)")
    .eq("room_id", salaId)
    .order("created_at", { ascending: false });
  if (error) return null;
  const filas = (data ?? []) as unknown as FilaFoto[];
  if (filas.length === 0) return [];
  const rutas = filas.flatMap((f) => [f.path, f.thumb_path]);
  const { data: firmadas, error: falloFirma } = await db.storage.from(BUCKET_FOTOS).createSignedUrls(rutas, CADUCIDAD_ENLACE_S);
  if (falloFirma || !firmadas) return null;
  const enlace = new Map(firmadas.map((f) => [f.path, f.signedUrl]));
  return filas
    .map((f) => ({
      id: f.id,
      subidaPor: f.participant_id,
      aliasSubidaPor: f.participants?.alias ?? null,
      cuando: f.created_at,
      url: enlace.get(f.path) ?? "",
      urlMiniatura: enlace.get(f.thumb_path) ?? "",
    }))
    .filter((f) => f.url && f.urlMiniatura);
}

/** Cuántas fotos tiene la sala; null si la tabla aún no existe. */
export async function contarFotos(db: SupabaseClient, salaId: string): Promise<number | null> {
  const { count, error } = await db.from("room_photos").select("id", { count: "exact", head: true }).eq("room_id", salaId);
  return error ? null : (count ?? 0);
}

/**
 * Borra todas las fotos de una sala: los archivos de su carpeta en el bucket y sus filas.
 * No falla nunca: si la migración no está aplicada, no hay nada que borrar.
 */
export async function borrarFotosDeSala(db: SupabaseClient, salaId: string): Promise<void> {
  try {
    const bucket = db.storage.from(BUCKET_FOTOS);
    // Lo que hay en la carpeta de la sala, también algún archivo que se quedara sin fila.
    for (let vuelta = 0; vuelta < 10; vuelta++) {
      const { data } = await bucket.list(salaId, { limit: 1000 });
      if (!data || data.length === 0) break;
      const { error } = await bucket.remove(data.map((o) => `${salaId}/${o.name}`));
      if (error) break;
    }
    await db.from("room_photos").delete().eq("room_id", salaId);
  } catch {
    // Sin bucket o sin tabla: nada que borrar.
  }
}

/**
 * Las salas con fotos que ya han terminado: cerradas, o sin actividad desde hace más de 5 días (FR-023).
 * Función pura, para decidir qué limpiar.
 */
export function salasTerminadas(
  filas: { room_id: string; rooms: { status: string; last_activity_at: string } | null }[],
  ahora: number,
): string[] {
  const ids = new Set<string>();
  for (const f of filas) {
    const sala = f.rooms;
    if (!sala) continue;
    const caducada = ahora - new Date(sala.last_activity_at).getTime() > CADUCIDAD_SALA_MS;
    if (sala.status === "closed" || caducada) ids.add(f.room_id);
  }
  return [...ids];
}

/**
 * Por si nadie vuelve a abrir una sala que terminó: al crear una sala nueva se borran las fotos
 * de las salas cerradas o caducadas. No falla nunca.
 */
export async function limpiarFotosDeSalasTerminadas(db: SupabaseClient, ahora = Date.now()): Promise<void> {
  try {
    const { data, error } = await db.from("room_photos").select("room_id, rooms(status, last_activity_at)").limit(1000);
    if (error || !data) return;
    const ids = salasTerminadas(
      data as unknown as { room_id: string; rooms: { status: string; last_activity_at: string } | null }[],
      ahora,
    );
    for (const id of ids) await borrarFotosDeSala(db, id);
  } catch {
    // Sin tabla: nada que limpiar.
  }
}

/** FR-043: desde cuándo pueden subir fotos los invitados en la sala, o null. Sin la migración 0013, null: no hay bloqueo. */
export async function fotosDesdeDeSala(db: SupabaseClient, salaId: string): Promise<string | null> {
  try {
    const { data, error } = await db.from("rooms").select("photos_from").eq("id", salaId).maybeSingle();
    if (error || !data) return null;
    return typeof data.photos_from === "string" ? data.photos_from : null;
  } catch {
    return null;
  }
}
