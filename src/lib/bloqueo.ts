import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * HU5 / FR-011 / FR-012: bloqueo de una canción después de sonar.
 * - minutos: no se puede volver a pedir hasta que pasen `cooldown_minutes` desde que sonó (0 = sin bloqueo).
 * - definitivo: una canción que ya sonó no vuelve a sonar en esa sala.
 * Solo cuentan las que sonaron de verdad (`played`), no las que se saltaron por no poder reproducirse.
 */
export type BloqueoSonada = { definitivo: true } | { definitivo: false; minutosRestantes: number };

/** Cómo bloquea esta sala las canciones que ya sonaron. */
export interface AjustesBloqueo {
  cooldown_mode: string;
  cooldown_minutes: number | null;
}

export async function leerAjustesBloqueo(db: SupabaseClient, salaId: string): Promise<AjustesBloqueo | null> {
  const { data } = await db.from("rooms").select("cooldown_mode, cooldown_minutes").eq("id", salaId).single();
  return data;
}

/**
 * `ajustes` es opcional: quien ya los está pidiendo (por ejemplo, a la vez que busca en YouTube)
 * los pasa para no esperar otra consulta.
 */
export async function bloqueosTrasSonar(
  db: SupabaseClient,
  salaId: string,
  youtubeIds: string[],
  ajustes?: AjustesBloqueo | null | Promise<AjustesBloqueo | null>,
): Promise<Map<string, BloqueoSonada>> {
  const bloqueos = new Map<string, BloqueoSonada>();
  if (youtubeIds.length === 0) return bloqueos;

  const sala = ajustes === undefined ? await leerAjustesBloqueo(db, salaId) : await ajustes;
  if (!sala) return bloqueos;
  const definitivo = sala.cooldown_mode === "permanent";
  const minutos: number = sala.cooldown_minutes ?? 60;
  if (!definitivo && minutos <= 0) return bloqueos;

  let consulta = db
    .from("queue_items")
    .select("youtube_id, played_at")
    .eq("room_id", salaId)
    .eq("status", "played")
    .in("youtube_id", youtubeIds);
  const ahora = Date.now();
  if (!definitivo) consulta = consulta.gte("played_at", new Date(ahora - minutos * 60_000).toISOString());
  const { data } = await consulta;

  for (const fila of data ?? []) {
    if (definitivo) {
      bloqueos.set(fila.youtube_id, { definitivo: true });
      continue;
    }
    const restantes = Math.max(1, Math.ceil((new Date(fila.played_at).getTime() + minutos * 60_000 - ahora) / 60_000));
    const previo = bloqueos.get(fila.youtube_id);
    if (!previo || (!previo.definitivo && restantes > previo.minutosRestantes))
      bloqueos.set(fila.youtube_id, { definitivo: false, minutosRestantes: restantes });
  }
  return bloqueos;
}

/** Texto para quien intenta añadirla (HU5 escenario 2). */
export function mensajeBloqueo(b: BloqueoSonada): string {
  return b.definitivo
    ? "Ya sonó en esta sala y no se puede volver a poner."
    : `Ya sonó, podrás volver a ponerla en ${textoMinutos(b.minutosRestantes)}.`;
}

/** Texto corto para la lista de resultados (como en el diseño: «Ya sonó · disponible en 42 min»). */
export function etiquetaBloqueo(b: BloqueoSonada): string {
  return b.definitivo ? "Ya sonó en esta sala" : `Ya sonó · disponible en ${textoMinutos(b.minutosRestantes)}`;
}

function textoMinutos(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}
