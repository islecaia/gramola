-- Gramola: repartir turnos (FR-044, gdd/encargos/repartir-turnos.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0013).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva se comporta como desactivado.
-- Cómo deshacerlo: alter table public.rooms drop column if exists share_turns;

-- share_turns: si está activo, las canciones se reparten por rondas entre quienes las añadieron.
alter table public.rooms add column if not exists share_turns boolean not null default false;
