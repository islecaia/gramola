-- Gramola: pase de un solo uso (FR-039, gdd/encargos/pase-un-uso.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0008).
-- Compatible hacia atrás: room_passes (0008) no se toca, así que la versión anterior sigue funcionando.
-- Cómo deshacerlo: drop table if exists public.room_invites;

-- Un pase por invitación: deja entrar a una sola persona (used_at y used_by se rellenan al usarlo).
-- Con RLS y sin políticas: el navegador no lo puede leer, solo el servidor (service_role).
create table if not exists public.room_invites (
  pass text primary key check (char_length(pass) between 8 and 64),
  room_id uuid not null references public.rooms (id) on delete cascade,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid references public.participants (id) on delete set null
);
create index if not exists room_invites_room_idx on public.room_invites (room_id);
alter table public.room_invites enable row level security;
