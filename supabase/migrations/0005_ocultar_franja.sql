-- GramolaIsleca: ocultar la franja del QR en la pantalla grande (HU6, FR-034).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0004).
-- Compatible hacia atrás: la versión anterior de la app no lee esta columna.

-- show_sidebar: si la pantalla grande enseña la franja con el QR y «A continuación» (por defecto, sí).
alter table public.rooms add column show_sidebar boolean not null default true;
