-- Exclusivo del emisor GoTrue efímero. No instalar en una base alojada.
create table public.qa_mcp_clients(client_id uuid primary key, owner_id uuid not null);
alter table public.qa_mcp_clients enable row level security;
revoke all on public.qa_mcp_clients from public,anon,authenticated;
grant insert on public.qa_mcp_clients to service_role;
grant select on public.qa_mcp_clients to supabase_auth_admin;
create policy qa_issuer on public.qa_mcp_clients for select to supabase_auth_admin using (true);
create function public.qa_token(event jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare claims jsonb := event->'claims';
begin
  if claims->>'client_id' is not null and exists(
    select from public.qa_mcp_clients
    where client_id::text=claims->>'client_id' and owner_id::text=claims->>'sub'
  ) then
    claims:=jsonb_set(claims,'{aud}','["authenticated","http://localhost:3307/api/mcp/coupons"]'::jsonb);
  end if;
  return jsonb_build_object('claims',claims);
end $$;
revoke all on function public.qa_token(jsonb) from public,anon,authenticated;
grant execute on function public.qa_token(jsonb) to supabase_auth_admin;
