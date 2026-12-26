-- Gramola: escucha individual (FR-040, gdd/encargos/escucha-individual.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0009).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva se comporta como desactivada.
-- Cómo deshacerlo: alter table public.rooms drop column if exists solo_listening;

-- solo_listening: si está activa, cada uno escucha la lista en su dispositivo y la reproducción común se para.
alter table public.rooms add column if not exists solo_listening boolean not null default false;
