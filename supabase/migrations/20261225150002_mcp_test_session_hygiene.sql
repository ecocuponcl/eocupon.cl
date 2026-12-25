-- =============================================================================
-- 20261225150002_mcp_test_session_hygiene.sql
--
-- Utilidad de higiene para las pruebas E2E de OAuth/MCP.
--
-- Contexto: los flujos de prueba crean muchas sesiones con magic links y dejan
-- autorizaciones OAuth en estado pendiente. Eso satura al usuario de pruebas y
-- hace que /oauth/authorizations/{id}/consent devuelva 404 o 400
-- ("authorization request is no longer valid").
--
-- Esta función SOLO opera sobre el usuario indicado (el de pruebas del
-- proyecto) y solo elimina:
--   * sesiones expiradas (not_after pasado)
--   * sesiones sin cliente OAuth con más de 2 horas de antigüedad
--   * autorizaciones OAuth pendientes con más de 10 minutos (si la tabla existe)
--
-- No toca sesiones OAuth vigentes ni consents otorgados.
-- Ejecutable únicamente por service_role (revocada a anon/authenticated).
-- =============================================================================

create or replace function public.mcp_test_session_hygiene(
  target_user uuid
) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sessions integer := 0;
  v_n        integer;
  v_auths    integer := 0;
begin
  if target_user is null or not exists (
    select 1 from auth.users u where u.id = target_user
  ) then
    raise invalid_parameter_value using message = 'target_user no existe.';
  end if;

  -- 1) Sesiones expiradas del usuario de pruebas
  delete from auth.sessions
  where user_id = target_user
    and not_after is not null
    and not_after <= now();
  get diagnostics v_n = row_count;
  v_sessions := v_sessions + v_n;

  -- 2) Sesiones sin cliente OAuth, antiguas (dashboard/pruebas)
  delete from auth.sessions
  where user_id = target_user
    and oauth_client_id is null
    and created_at <= now() - interval '2 hours';
  get diagnostics v_n = row_count;
  v_sessions := v_sessions + v_n;

  -- 3) Autorizaciones OAuth pendientes y viejas, si la tabla existe
  if to_regclass('auth.oauth_authorizations') is not null then
    delete from auth.oauth_authorizations
    where user_id = target_user
      and status = 'pending'
      and created_at <= now() - interval '10 minutes';
    get diagnostics v_n = row_count;
    v_auths := v_n;
  end if;

  return jsonb_build_object(
    'target_user',      target_user,
    'sessions_cleaned', v_sessions,
    'auths_cleaned',    v_auths,
    'at',               now()
  );
end;
$$;

revoke all on function public.mcp_test_session_hygiene(uuid) from public, anon, authenticated;
-- service_role conserva execute por defecto del propietario postgres.
