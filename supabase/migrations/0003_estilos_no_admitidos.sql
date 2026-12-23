-- GramolaIsleca: estilos no admitidos (HU11, FR-031).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0002).
-- Es compatible hacia atrás: la versión anterior de la app no lee esta columna y sigue funcionando.

-- Un estilo marcado como no admitido: las canciones de ese estilo no entran en la cola.
alter table public.styles
  add column excluded boolean not null default false;
