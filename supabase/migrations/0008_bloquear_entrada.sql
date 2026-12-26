-- Gramola: bloquear entrada (FR-039, gdd/encargos/bloquear-entrada.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0007).
-- Compatible hacia atrás: la versión anterior de la app no lee esto; sin la columna, la nueva deja la entrada abierta.
-- Cómo deshacerlo:
--   drop table if exists public.room_passes;
--   alter table public.rooms drop column if exists entry_locked;

-- entry_locked: si está activo, solo entra alguien nuevo con el pase (por defecto, abierta).
alter table public.rooms add column if not exists entry_locked boolean not null default false;

-- El pase de cada sala. Con RLS y sin políticas: el navegador no lo puede leer, solo el servidor (service_role).
create table if not exists public.room_passes (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  pass text not null check (char_length(pass) between 8 and 64)
);
alter table public.room_passes enable row level security;

-- Por si el proyecto se creó sin «Grant API access to new tables automatically»: el servidor puede con todas las tablas.
-- (Solo service_role; anon y authenticated no reciben nada nuevo.)
grant all on all tables in schema public to service_role;
