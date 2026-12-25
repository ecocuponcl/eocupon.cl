-- =============================================================================
-- 20261225150100_mcp_test_session_hygiene_v2.sql
--
-- v2 de la utilidad de higiene para pruebas E2E de OAuth/MCP.
--
-- Modo aggressive (solo usuario de pruebas): además de la limpieza base,
--   * revoca los consents OAuth vigentes del usuario (por cliente)
--   * elimina las sesiones OAuth vigentes (oauth_client_id not null)
--   * purga autorizaciones pendientes sin límite de antigüedad
--
-- Esto devuelve el estado del usuario de pruebas al punto previo a cualquier
-- conector, permitiendo repetir el flujo completo authorize→consent→token
-- cuando los grants solapados hacen que el approve devuelva 404/400.
-- =============================================================================

create or replace function public.mcp_test_session_hygiene(
  target_user uuid,
  aggressive  boolean default false
) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sessions integer := 0;
  v_oauth_sessions integer := 0;
  v_consents integer := 0;
  v_auths    integer := 0;
  v_n        integer;
begin
  if target_user is null or not exists (
    select 1 from auth.users u where u.id = target_user
  ) then
    raise invalid_parameter_value using message = 'target_user no existe.';
  end if;

  -- 1) Sesiones expiradas
  delete from auth.sessions
  where user_id = target_user
    and not_after is not null and not_after <= now();
  get diagnostics v_n = row_count; v_sessions := v_sessions + v_n;

  -- 2) Sesiones dashboard/pruebas antiguas
  delete from auth.sessions
  where user_id = target_user
    and oauth_client_id is null
    and created_at <= now() - interval '2 hours';
  get diagnostics v_n = row_count; v_sessions := v_sessions + v_n;

  if aggressive then
    -- 3a) Sesiones OAuth vigentes del usuario de pruebas
    delete from auth.sessions
    where user_id = target_user
      and oauth_client_id is not null;
    get diagnostics v_n = row_count; v_oauth_sessions := v_n;

    -- 3b) Consents vigentes → revocados
    update auth.oauth_consents
       set revoked_at = now()
     where user_id = target_user
       and revoked_at is null;
    get diagnostics v_n = row_count; v_consents := v_n;
  end if;

  -- 4) Autorizaciones pendientes
  if to_regclass('auth.oauth_authorizations') is not null then
    delete from auth.oauth_authorizations
    where user_id = target_user
      and status = 'pending'
      and (aggressive or created_at <= now() - interval '10 minutes');
    get diagnostics v_n = row_count; v_auths := v_n;
  end if;

  return jsonb_build_object(
    'target_user',        target_user,
    'aggressive',         aggressive,
    'sessions_cleaned',   v_sessions,
    'oauth_sessions_cleaned', v_oauth_sessions,
    'consents_revoked',   v_consents,
    'auths_cleaned',      v_auths,
    'at',                 now()
  );
end;
$$;

revoke all on function public.mcp_test_session_hygiene(uuid, boolean) from public, anon, authenticated;
-- service_role conserva execute por defecto.
