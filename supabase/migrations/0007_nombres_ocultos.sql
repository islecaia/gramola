-- Gramola: nombres ocultos (FR-037, gdd/encargos/nombres-ocultos.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0006).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva se comporta como apagado.
-- Cómo deshacerlo: alter table public.rooms drop column if exists hide_names;

-- hide_names: si está activo, los invitados no ven quién puso cada canción (por defecto, no).
alter table public.rooms add column if not exists hide_names boolean not null default false;
