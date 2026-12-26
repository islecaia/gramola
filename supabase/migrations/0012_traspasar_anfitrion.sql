-- Gramola: pasar el anfitrión a otra persona (FR-042, gdd/encargos/traspasar-anfitrion.md).
-- Cómo aplicarlo: Supabase → SQL Editor → pega este fichero → Run (después de 0011).
-- Compatible hacia atrás: la versión anterior de la app no usa esta función.
-- Cómo deshacerlo: drop function if exists public.traspasar_anfitrion(uuid, uuid, uuid);

-- Traspaso atómico: todo pasa dentro de una transacción. Primero el anfitrión antiguo deja de serlo (así el índice
-- participants_one_host_idx no salta) y después el nuevo pasa a anfitrión. Si el nuevo no vale (no es de la sala
-- o está expulsado), se lanza un error y se deshace también el primer cambio: nunca hay cero ni dos anfitriones.
-- Devuelve false si quien pide ya no es el anfitrión (no cambia nada).
create or replace function public.traspasar_anfitrion(p_sala uuid, p_antiguo uuid, p_nuevo uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_antiguo = p_nuevo then
    return false;
  end if;

  update public.participants
     set role = 'admin'
   where id = p_antiguo and room_id = p_sala and role = 'host';
  if not found then
    return false;
  end if;

  update public.participants
     set role = 'host'
   where id = p_nuevo
     and room_id = p_sala
     and (expelled_at is null or (expelled_until is not null and expelled_until <= now()));
  if not found then
    raise exception 'traspaso_no_valido';
  end if;

  return true;
end;
$$;

-- Solo el servidor (service_role) puede llamarla.
revoke all on function public.traspasar_anfitrion(uuid, uuid, uuid) from public;
revoke all on function public.traspasar_anfitrion(uuid, uuid, uuid) from anon, authenticated;
grant execute on function public.traspasar_anfitrion(uuid, uuid, uuid) to service_role;
