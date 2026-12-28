-- Gramola: ranking en la pantalla grande (FR-051, gdd/encargos/ranking.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0016).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva enseña el top 3
-- (como si estuviera activado) y el interruptor avisa de que falta la migración.
-- Cómo deshacerlo: alter table public.rooms drop column if exists show_ranking;

-- show_ranking: si el top 3 de quién pone más canciones sale en la franja de la pantalla grande.
alter table public.rooms add column if not exists show_ranking boolean not null default true;
