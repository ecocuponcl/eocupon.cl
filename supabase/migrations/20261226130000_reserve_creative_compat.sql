begin;

-- Iteración 02 · compatibilidad con el código ya desplegado.
--
-- 20261226110000_creative_modes.sql reemplazó reserve_creative por la firma de
-- 7 parámetros (con `m text default 'compose'`) y durante la aplicación directa
-- se eliminó además la firma anterior de 6 parámetros. El código en producción
-- (main) sigue llamando a reserve_creative(u,c,p,k,h,cap) sin `m`: sin esta
-- sobrecarga, esa llamada fallaría con "function does not exist".
--
-- Esta sobrecarga delega en la firma de 7 parámetros con el modo de composición
-- local, que es exactamente el comportamiento previo (único modo existente).

create or replace function public.reserve_creative(
  u uuid, c uuid, p uuid, k uuid, h text, cap int
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
begin
  return public.reserve_creative(u, c, p, k, h, cap, 'compose');
end $$;

revoke all on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer) to service_role;
commit;
