begin;
create table public.creative_generations(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null,
 coupon_id uuid not null, photo_id uuid not null, request_key uuid not null,
 offer_hash text not null, version integer not null,
 status text not null check(status in ('pending','ready','saved','failed','reconciling')),
 cost_micros bigint, currency text, created_at timestamptz not null default now(),
 foreign key(photo_id,owner_id,coupon_id) references public.creative_photos(id,owner_id,coupon_id) on delete cascade,
 unique(owner_id,request_key),unique(coupon_id,version)
);
create table public.coupon_creatives(
 id uuid primary key default gen_random_uuid(),
 generation_id uuid not null references public.creative_generations on delete cascade,
 format text not null check(format in ('square','feed','story')), path text unique not null,
 unique(generation_id,format)
);
alter table public.creative_generations enable row level security;
alter table public.coupon_creatives enable row level security;
revoke all on public.creative_generations,public.coupon_creatives from anon,authenticated;
grant all on public.creative_generations,public.coupon_creatives to service_role;
commit;
