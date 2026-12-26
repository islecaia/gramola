-- Gramola: fotos de la fiesta (FR-041, gdd/encargos/fotos.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0010).
-- Compatible hacia atrás: la versión anterior de la app no usa ni la tabla ni el bucket.
-- Cómo deshacerlo:
--   drop table if exists public.room_photos;
--   y en Storage → bucket «fotos» → vaciarlo y borrarlo (Supabase no deja borrar un bucket con archivos desde SQL).

-- Una fila por foto. Los archivos van en el bucket privado «fotos», bajo la carpeta de la sala (salaId/…).
create table if not exists public.room_photos (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  participant_id uuid references public.participants (id) on delete set null,
  path text not null,
  thumb_path text not null,
  created_at timestamptz not null default now()
);
create index if not exists room_photos_room_idx on public.room_photos (room_id, created_at desc);

-- Como la cola: el navegador puede leer las filas (para el tiempo real), pero no escribir.
-- Las filas solo dicen qué foto hay; para verla hace falta un enlace firmado que da el servidor.
alter table public.room_photos enable row level security;
drop policy if exists "leer fotos" on public.room_photos;
create policy "leer fotos" on public.room_photos for select using (true);
grant select on public.room_photos to anon, authenticated;
grant all on public.room_photos to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_photos'
  ) then
    alter publication supabase_realtime add table public.room_photos;
  end if;
end $$;

-- Bucket privado: solo JPEG de 1 MB como máximo. Sin políticas: solo el servidor (service_role) lee y escribe.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];
