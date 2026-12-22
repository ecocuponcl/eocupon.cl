begin;
alter table public.connect_visits drop constraint connect_visits_channel_check;
alter table public.connect_visits add constraint connect_visits_channel_check
 check(channel in ('instagram','publora','jumpseller','qr','whatsapp','direct'));
alter table public.publora_posts
 add column account_id uuid references public.connect_accounts on delete set null,
 add column channel_key text, add column offer_version timestamptz,
 add column channel_limit int not null default 3 check(channel_limit between 1 and 3),
 add column delivery text check(delivery in ('sending','scheduled','published','failed','review'));
create unique index publora_unique_delivery on public.publora_posts(owner_id,coupon_id,channel_key,offer_version);
create unique index publora_group on public.publora_posts(post_group_id) where post_group_id is not null;

create function public.guard_connect_owner() returns trigger language plpgsql set search_path='' as $$
declare merchant uuid; account uuid; provider_name text;
begin
 select user_id into strict merchant from public.coupons where id=new.coupon_id for share;
 if tg_table_name='connect_offers' then
    select account_id into strict account from public.connect_products where id=new.product_id;
    provider_name:='jumpseller';
 else
    account:=new.account_id;
    provider_name:=case when tg_table_name='connect_posts' then 'instagram' else 'publora' end;
 end if;
 if not exists(select from public.connect_accounts where id=account and owner_id=merchant and provider=provider_name)
   or public.effective_plan_for(merchant)='free'
   or (provider_name='jumpseller' and public.effective_plan_for(merchant) not in ('business','agencia'))
   then raise exception 'invalid account' using errcode='42501'; end if;
 if provider_name='publora' then
   perform pg_advisory_xact_lock(hashtextextended(merchant::text,42));
   if merchant<>new.owner_id or not exists(select from public.coupons where id=new.coupon_id
      and updated_at=new.offer_version and is_public and (expires_campaign_at is null or expires_campaign_at>new.scheduled_at))
      then raise exception 'invalid promotion'; end if;
   if (select count(distinct channel_key) from public.publora_posts where owner_id=merchant
       and channel_key<>new.channel_key and created_at>=date_trunc('month',now(),'America/Santiago'))>=new.channel_limit
      then raise exception 'channel limit'; end if;
 end if;
 return new;
end $$;
create trigger check_publora_owner before insert on public.publora_posts for each row execute function public.guard_connect_owner();
create trigger check_connect_owner before insert on public.connect_posts for each row execute function public.guard_connect_owner();
create trigger check_offer_owner before insert or update on public.connect_offers for each row execute function public.guard_connect_owner();
revoke all on function public.guard_connect_owner() from public,anon,authenticated;
commit;
