-- Tarjetas de premios sin descuento: reutilizan instancias/canjes y límites de plan.
-- La restricción original se conserva para los cupones convencionales.
begin;
alter table public.coupons drop constraint if exists coupons_discount_percentage_check;
alter table public.coupons add constraint coupons_discount_percentage_check check (
  (discount_percentage between 1 and 100)
  or (discount_percentage = 0 and loyalty_goal is not null
      and loyalty_prize is not null and length(btrim(loyalty_prize)) > 0
      and redemption_period is not null and redemption_period = 'unlimited')
);
-- Para tarjetas nuevas (0%): no se permite exceder la meta. El lock también
-- serializa con la entrega de premio. Los descuentos heredados no cambian.
create or replace function public.guard_rewards_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_goal integer; v_discount integer; v_reset timestamptz; v_count integer;
begin
  select c.loyalty_goal, c.discount_percentage, ci.loyalty_reset_at
  into v_goal, v_discount, v_reset
  from public.coupon_instances ci join public.coupons c on c.id = ci.coupon_id
  where ci.id = new.instance_id and c.discount_percentage = 0 and c.loyalty_goal is not null for update of ci;
  if v_discount = 0 and v_goal is not null then
    select count(*) into v_count from public.redemptions
    where instance_id = new.instance_id
      and redeemed_at > coalesce(v_reset, '-infinity'::timestamptz);
    if v_count >= v_goal then
      raise exception 'reward_card_complete' using errcode = '23514';
    end if;
    new.redeemed_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_rewards_stamp() from public, anon, authenticated;
drop trigger if exists rewards_stamp_cap on public.redemptions;
create trigger rewards_stamp_cap before insert on public.redemptions
for each row execute function public.guard_rewards_stamp();

-- Mantener el comportamiento histórico de reset para cupones que incluyen descuento;
-- un programa exclusivamente de premios solo permite reiniciar una tarjeta completa.
create or replace function public.reset_loyalty_card(p_instance_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_goal integer; v_discount integer; v_reset timestamptz;
  v_active boolean; v_expires timestamptz; v_campaign_expires timestamptz; v_count integer;
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'client_id', '') <> '' then return false; end if;
  select c.user_id,c.loyalty_goal,c.discount_percentage,ci.loyalty_reset_at,
         ci.is_active,ci.expires_at,c.expires_campaign_at
  into v_owner,v_goal,v_discount,v_reset,v_active,v_expires,v_campaign_expires
  from public.coupon_instances ci join public.coupons c on c.id=ci.coupon_id
  where ci.id=p_instance_id for update of ci;
  if v_owner is null or v_owner <> auth.uid() then return false; end if;
  if v_discount=0 then
    if v_goal is null or not v_active or v_expires <= now() or v_campaign_expires <= now() then return false; end if;
    select count(*) into v_count from public.redemptions
    where instance_id=p_instance_id and redeemed_at>coalesce(v_reset,'-infinity'::timestamptz);
    if v_count<v_goal then return false; end if;
  end if;
  update public.coupon_instances set loyalty_reset_at=clock_timestamp(),updated_at=now()
    where id=p_instance_id;
  return true;
end;
$$;
revoke execute on function public.reset_loyalty_card(uuid) from public, anon;
grant execute on function public.reset_loyalty_card(uuid) to authenticated;
-- Puerta de compatibilidad: publicar la interfaz antes de migrar aún no
-- habilita nuevos programas 0%. No expone filas ni usa SECURITY DEFINER.
create or replace function public.rewards_standalone_ready()
returns boolean language sql stable security invoker set search_path = pg_catalog as $$
  select exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.redemptions'::regclass
      and tgname = 'rewards_stamp_cap' and tgenabled in ('O','A')
  );
$$;
revoke execute on function public.rewards_standalone_ready() from public, anon;
grant execute on function public.rewards_standalone_ready() to authenticated;
commit;
