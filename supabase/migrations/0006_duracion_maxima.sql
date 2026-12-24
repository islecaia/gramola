-- GramolaIsleca: duración máxima de una canción, por sala (FR-021).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0005).
-- Compatible hacia atrás: por defecto 10 minutos, como hasta ahora.

-- max_duration_min: minutos que puede durar una canción (1 a 180), o null = sin límite.
alter table public.rooms add column max_duration_min integer default 10
  check (max_duration_min is null or max_duration_min between 1 and 180);

-- El tope de 10 minutos ya no es fijo: la cola solo exige una duración no negativa.
alter table public.queue_items drop constraint if exists queue_items_duration_s_check;
alter table public.queue_items add constraint queue_items_duration_s_check check (duration_s >= 0);
