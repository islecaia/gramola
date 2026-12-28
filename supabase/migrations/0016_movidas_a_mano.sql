-- Gramola: mezclar la cola respetando lo movido a mano (FR-049, gdd/encargos/mezclar.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0015).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva mezcla todo
-- (no sabe qué se arrastró) y arrastrar sigue funcionando.
-- Cómo deshacerlo: alter table public.queue_items drop column if exists moved_by_hand;

-- moved_by_hand: la canción se colocó arrastrándola (FR-017). «Mezclar» la deja en su sitio.
alter table public.queue_items add column if not exists moved_by_hand boolean not null default false;
