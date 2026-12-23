-- GramolaIsleca: expulsar a alguien de la sala (HU12, FR-032).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0003).
-- Es compatible hacia atrás: la versión anterior de la app no lee estas columnas y sigue funcionando.

-- expelled_at: cuándo se le expulsó (null = no está expulsado).
-- expelled_until: hasta cuándo; null con expelled_at puesto = sin límite.
alter table public.participants
  add column expelled_at timestamptz,
  add column expelled_until timestamptz;
