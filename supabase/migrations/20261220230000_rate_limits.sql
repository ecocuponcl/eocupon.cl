-- =============================================================================
-- 20261220230000_rate_limits.sql
--
-- Rate limiting persistido en Postgres para los endpoints públicos anónimos
-- (/api/track y /api/coupon-instance).
--
-- Por qué en la base y no en memoria: la app corre en Vercel Fluid Compute,
-- donde cada instancia de función es efímera y sin memoria compartida; un
-- contador en memoria no limita nada a nivel global. Upstash requeriría una
-- cuenta y credenciales nuevas; Postgres ya es el sistema de registro.
--
-- Diseño: ventana fija por minuto, clave arbitraria compuesta por la ruta.
-- El contador se actualiza con bloqueo advisory por clave (evita carreras y
-- filas bloqueadas entre claves distintas). Solo service_role puede llamar a
-- check_rate_limit: anon/authenticated tienen EXECUTE revocado.
--
-- La política de la aplicación es fail-open: si la RPC falla, la petición se
-- acepta y se registra el error. Prioriza no romper flujos legítimos de
-- generación/consulta/canje por un fallo del limitador.
-- =============================================================================

begin;

create table if not exists public.rate_limit_hits (
  key text primary key,
  window_start timestamptz not null,
  hits bigint not null default 0
);

alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from public, anon, authenticated;
grant all on public.rate_limit_hits to service_role;

-- Poda oportunista: al abrir una ventana nueva para cualquier clave, se borran
-- ventanas cerradas con más de una hora de antigüedad. Mantiene la tabla
-- acotada sin cron externo.
create or replace function public.check_rate_limit(
  p_key text,
  p_limit bigint,
  p_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now   timestamptz := now();
  v_start timestamptz;
  v_hits  bigint;
begin
  if p_key is null or length(p_key) > 512 or p_limit is null or p_limit < 1
     or p_seconds is null or p_seconds < 1 then
    -- Parámetros inválidos: no limitamos (fail-open controlado).
    return true;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));

  select window_start, hits into v_start, v_hits
    from public.rate_limit_hits where key = p_key for update;

  if not found or v_now - v_start >= make_interval(secs => p_seconds) then
    delete from public.rate_limit_hits where key = p_key;
    insert into public.rate_limit_hits(key, window_start, hits)
      values (p_key, v_now, 1);
    delete from public.rate_limit_hits
      where window_start < v_now - interval '1 hour';
    return true;
  end if;

  update public.rate_limit_hits
     set hits = hits + 1
   where key = p_key
   returning hits into v_hits;

  return v_hits <= p_limit;
end;
$$;

revoke execute on function public.check_rate_limit(text, bigint, integer)
  from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, bigint, integer)
  to service_role;

commit;
