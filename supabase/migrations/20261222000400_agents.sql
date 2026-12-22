begin;
create table public.agent_grants(
 owner_id uuid references auth.users on delete cascade, client_id uuid, capabilities text[] not null,
 approved_at timestamptz not null default now(), revoked_at timestamptz,
 primary key(owner_id,client_id),
 check(capabilities <@ array['read','draft','link','publish','creative','generate','share'])
);
create table public.agent_actions(
 id uuid primary key default gen_random_uuid(), owner_id uuid references auth.users on delete cascade,
 client_id uuid not null, capability text not null, action text not null, authorized_at timestamptz default now()
);
create index agent_actions_owner on public.agent_actions(owner_id,authorized_at);
alter table public.agent_grants enable row level security;
alter table public.agent_actions enable row level security;
revoke all on public.agent_grants,public.agent_actions from public,anon,authenticated;
grant all on public.agent_grants,public.agent_actions to service_role;
create function public.authorize_agent_action(p_owner uuid,p_client uuid,p_capability text,p_action text)
returns boolean language plpgsql set search_path='' as $$
begin
 perform 1 from public.agent_grants where owner_id=p_owner and client_id=p_client
 and revoked_at is null and p_capability=any(capabilities) for share;
 if not found then return false; end if;
 insert into public.agent_actions(owner_id,client_id,capability,action)
 values(p_owner,p_client,p_capability,p_action);
 return true;
end $$;
revoke all on function public.authorize_agent_action(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.authorize_agent_action(uuid,uuid,text,text) to service_role;
-- Los tokens delegados usan el servidor de herramientas para acceder a datos comerciales.
do $$
declare t text;
begin
 foreach t in array array['profiles','coupons','coupon_instances','redemptions'] loop
  execute format('create policy dashboard_session_only on public.%I as restrictive for all to authenticated
    using ((select nullif(current_setting(''request.jwt.claims'',true),'''')::jsonb->>''client_id'') is null) with check ((select nullif(current_setting(''request.jwt.claims'',true),'''')::jsonb->>''client_id'') is null)',t);
 end loop;
end $$;
commit;
