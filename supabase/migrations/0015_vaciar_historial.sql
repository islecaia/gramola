-- Gramola: vaciar «Ya han sonado» (FR-048, gdd/encargos/vaciar.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0014).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva enseña todo el historial.
-- Cómo deshacerlo: alter table public.rooms drop column if exists history_cleared_at;

-- history_cleared_at: cuándo se vació «Ya han sonado». La lista solo enseña lo que sonó después;
-- el bloqueo tras sonar sigue leyendo todas las canciones que sonaron.
alter table public.rooms add column if not exists history_cleared_at timestamptz;
