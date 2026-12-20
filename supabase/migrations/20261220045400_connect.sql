-- Backend only. No grants for Data API clients, including authenticated owners.
create table public.connect_states (
 digest text primary key, owner_id uuid not null references auth.users on delete cascade,
 provider text not null, expires_at timestamptz not null default now()+interval '10 minutes'
);
create table public.connect_accounts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users on delete cascade,
 provider text not null check(provider in ('jumpseller','instagram')),
 external_id text not null, label text not null, secret text not null,
 synced_at timestamptz, issue text, lease_until timestamptz not null default now(),
 unique(provider,external_id), unique(owner_id,provider)
);
create table public.connect_products (
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references public.connect_accounts on delete cascade,
 external_id text not null, variant text not null default '', title text not null,
 sku text, price numeric, stock numeric, batch uuid not null,
 unique(account_id,external_id,variant)
);
create table public.connect_offers (
 coupon_id uuid primary key references public.coupons on delete cascade,
 product_id uuid not null references public.connect_products on delete cascade
);
create index connect_offers_product on public.connect_offers(product_id);
create table public.connect_posts (
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references public.connect_accounts on delete cascade,
 coupon_id uuid not null references public.coupons on delete cascade,
 created_at timestamptz not null default now(), media_id text unique,
 container_id text, status text not null default 'preparing',
 reach bigint, unique(account_id,coupon_id)
);
create table public.connect_events (
 digest text primary key, account_id uuid not null references public.connect_accounts on delete cascade,
 kind text not null, created_at timestamptz not null default now(), pending boolean not null default true
);
create index connect_events_account on public.connect_events(account_id,pending);
create table public.connect_visits (
 id uuid primary key, coupon_id uuid not null references public.coupons on delete cascade,
 channel text not null check(channel in ('instagram','jumpseller','qr','whatsapp','direct')),
 created_at timestamptz not null default now(), instance_id uuid unique references public.coupon_instances on delete set null
);
create index connect_visits_coupon on public.connect_visits(coupon_id,channel);
create function public.connect_metrics(owner uuid) returns table(coupon_id uuid,channel text,visits bigint,claims bigint,redeemed bigint)
language sql stable set search_path='' as $$
 select v.coupon_id,v.channel,count(distinct v.id),count(distinct v.instance_id),count(r.id)
 from public.connect_visits v join public.coupons c on c.id=v.coupon_id
 left join public.redemptions r on r.instance_id=v.instance_id
 where c.user_id=owner group by v.coupon_id,v.channel
$$;
revoke all on function public.connect_metrics from public,anon,authenticated;
grant execute on function public.connect_metrics to service_role;
do $$
declare t text;
begin
 foreach t in array array['connect_states','connect_accounts','connect_products','connect_offers','connect_posts','connect_events','connect_visits'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
