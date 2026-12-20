begin;
create table public.creative_links(
 id uuid primary key default gen_random_uuid(),
 piece_id uuid not null references public.coupon_creatives on delete cascade,
 token_hash text unique not null, expires_at timestamptz not null default now()+interval '30 days',
 revoked_at timestamptz
);
alter table public.creative_links enable row level security;
revoke all on public.creative_links from anon,authenticated;
grant all on public.creative_links to service_role;
commit;
