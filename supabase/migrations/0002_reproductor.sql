-- GramolaIsleca: tarea 4, reproductor (HU4, FR-008, FR-009, FR-022).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0001).

-- Cuándo empezó a sonar cada canción: con la duración, todos calculan la barra de progreso.
-- Por qué se saltó (vídeo eliminado, bloqueado o que no se deja insertar), para avisarlo en la cola.
alter table public.queue_items
  add column started_at timestamptz,
  add column skip_reason text;

-- Un solo reproductor por sala (FR-022). player_participant_id ya existía; además se guarda
-- el dispositivo (un identificador aleatorio por pestaña) y su último latido: si deja de latir,
-- otro anfitrión o admin puede tomar el relevo.
alter table public.rooms
  add column player_device_id text,
  add column player_seen_at timestamptz;

-- Para el aviso «se saltó…»: últimas canciones terminadas de cada sala.
create index queue_items_room_played_idx on public.queue_items (room_id, played_at desc)
  where status in ('played', 'skipped');
