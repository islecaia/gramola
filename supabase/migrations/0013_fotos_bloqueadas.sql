-- Gramola: fotos bloqueadas hasta una fecha (FR-043, gdd/encargos/fotos-bloqueadas.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0012).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna; sin ella, la nueva deja subir fotos a todos.
-- Cómo deshacerlo: alter table public.rooms drop column if exists photos_from;

-- photos_from: desde cuándo pueden subir fotos los invitados (null = desde ya). Anfitrión y admins, siempre.
alter table public.rooms add column if not exists photos_from timestamptz;
