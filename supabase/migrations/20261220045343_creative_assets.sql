begin;
insert into storage.buckets(id,name,public)
values ('creative-private','creative-private',false);
create table public.creative_photos(
 id uuid primary key, owner_id uuid not null references auth.users on delete cascade,
 coupon_id uuid not null references public.coupons on delete cascade,
 path text unique not null, created_at timestamptz default now(),
 unique(id,owner_id,coupon_id)
);
alter table public.creative_photos enable row level security;
revoke all on public.creative_photos from anon,authenticated;
grant all on public.creative_photos to service_role;
commit;
