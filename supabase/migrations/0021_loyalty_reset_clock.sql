-- 0021_loyalty_reset_clock.sql
--
-- Corrige el reinicio de la tarjeta de premios para que use el MISMO reloj que
-- los sellos (la base de datos) y no el del servidor de la app.
--
-- Por qué: `redemptions.redeemed_at` se llena con `now()` (el inicio de la
-- transacción, según el reloj de Postgres). Antes, /api/loyalty/reset escribía
-- `loyalty_reset_at` con `new Date()` del proceso Node, que puede estar
-- adelantado o atrasado respecto de la base. Un sello posterior podía quedar
-- con `redeemed_at` MENOR que el reinicio y no contarse en la tarjeta nueva.
--
-- Con esta función el reinicio se marca con `clock_timestamp()` (reloj real de
-- Postgres, no el inicio de la transacción) y la comparación de sellos usa
-- `>` (estrictamente después del reinicio). La verificación de dueño se hace
-- en la propia función, con auth.uid().

begin;

create or replace function public.reset_loyalty_card(p_instance_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if auth.uid() is null then
    return false;
  end if;

  select c.user_id
    into v_owner
  from public.coupon_instances ci
  join public.coupons c on c.id = ci.coupon_id
  where ci.id = p_instance_id;

  if v_owner is null or v_owner <> auth.uid() then
    return false;
  end if;

  update public.coupon_instances
     set loyalty_reset_at = clock_timestamp(),
         updated_at = now()
   where id = p_instance_id;

  return true;
end;
$$;

revoke execute on function public.reset_loyalty_card(uuid) from public, anon;
grant execute on function public.reset_loyalty_card(uuid) to authenticated;

commit;