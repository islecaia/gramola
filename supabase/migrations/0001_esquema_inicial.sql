-- GramolaIsleca: esquema inicial (plan.md, «Modelo de datos»).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run.
--
-- Seguridad:
--   * El navegador (clave anon) solo puede LEER salas, participantes, estilos y cola.
--   * Todas las escrituras pasan por las rutas API del servidor (clave service_role),
--     que validan reglas y permisos (FR-010, FR-011, FR-015 a FR-018, FR-021).
--   * Los tokens de los participantes se guardan aparte, como hash, en una tabla
--     que el navegador no puede leer.

create extension if not exists pgcrypto;

-- Salas ---------------------------------------------------------------
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{6}$'),
  name text not null check (char_length(name) between 1 and 60),
  cooldown_mode text not null default 'minutes' check (cooldown_mode in ('minutes', 'permanent')),
  cooldown_minutes integer not null default 60 check (cooldown_minutes between 0 and 240),
  style_mode boolean not null default false,
  block_size integer not null default 5 check (block_size between 1 and 20),
  player_participant_id uuid,
  status text not null default 'active' check (status in ('active', 'closed')),
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Participantes -------------------------------------------------------
create table public.participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  alias text not null check (char_length(alias) between 1 and 30),
  role text not null default 'guest' check (role in ('host', 'admin', 'guest')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (room_id, alias)
);
create index participants_room_idx on public.participants (room_id);

-- Solo un anfitrión por sala.
create unique index participants_one_host_idx on public.participants (room_id) where role = 'host';

alter table public.rooms
  add constraint rooms_player_fk foreign key (player_participant_id)
  references public.participants (id) on delete set null;

-- Tokens anónimos (hash SHA-256). Sin acceso desde el navegador.
create table public.participant_tokens (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  token_hash text not null unique
);

-- Estilos (modo por estilos, HU9) --------------------------------------
create table public.styles (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  position integer not null,
  unique (room_id, name)
);
create index styles_room_idx on public.styles (room_id);

-- Cola ----------------------------------------------------------------
create table public.queue_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  channel text not null default '',
  duration_s integer not null check (duration_s between 0 and 600), -- FR-021: máx. 10 min
  thumbnail text not null default '',
  style_id uuid references public.styles (id) on delete set null,
  added_by uuid references public.participants (id) on delete set null,
  added_at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued', 'playing', 'played', 'skipped', 'removed')),
  played_at timestamptz,
  position double precision not null default extract(epoch from now())
);
create index queue_items_room_status_idx on public.queue_items (room_id, status, position);

-- FR-010 y caso límite «dos personas añaden la misma canción a la vez»:
-- una canción no puede estar dos veces en cola o sonando en la misma sala.
create unique index queue_items_no_dup_idx on public.queue_items (room_id, youtube_id)
  where status in ('queued', 'playing');

-- Solo una canción sonando por sala.
create unique index queue_items_one_playing_idx on public.queue_items (room_id)
  where status = 'playing';

-- Lectura pública (clave anon), sin escrituras -------------------------
alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.participant_tokens enable row level security;
alter table public.styles enable row level security;
alter table public.queue_items enable row level security;

create policy "leer salas" on public.rooms for select using (true);
create policy "leer participantes" on public.participants for select using (true);
create policy "leer estilos" on public.styles for select using (true);
create policy "leer cola" on public.queue_items for select using (true);
-- participant_tokens: sin políticas → solo la service_role puede tocarla.

-- Permisos explícitos, por si el proyecto se creó sin «Grant API access to new tables automatically».
grant usage on schema public to anon, authenticated, service_role;
grant select on public.rooms, public.participants, public.styles, public.queue_items to anon, authenticated;
grant all on public.rooms, public.participants, public.participant_tokens, public.styles, public.queue_items to service_role;

-- Tiempo real (FR-007) --------------------------------------------------
alter publication supabase_realtime add table public.rooms, public.participants, public.styles, public.queue_items;
