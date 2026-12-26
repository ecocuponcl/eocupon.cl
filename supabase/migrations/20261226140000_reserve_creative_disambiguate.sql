begin;

-- Iteración 02.1 · desambiguación de reserve_creative para PostgREST.
--
-- PROBLEMA (PGRST203): PostgREST 12 no puede elegir entre dos sobrecargas
-- cuando una es el subconjunto de la otra con DEFAULT:
--   public.reserve_creative(u,c,p,k,h,cap)                 ← 6 args (main)
--   public.reserve_creative(u,c,p,k,h,cap, m DEFAULT 'compose') ← 7 args
-- Al llamar con 6 named-params, ambas son candidatas → 300 PGRST203.
-- Verificado en entorno aislado (Postgres 17-alpine, iteración 02.1).
--
-- SOLUCIÓN: DROP + recreación de la firma de 7 sin DEFAULT.
-- ALTER FUNCTION no admite quitar un DEFAULT (confirmado en test aislado).
-- La lógica de negocio se extrae a _reserve_creative_impl (privada:
-- no expuesta en PostgREST porque empieza con _).
--
-- Resultado:
--   reserve_creative(6 args)  → callers de main desplegado, usa 'compose'.
--   reserve_creative(7 args)  → callers de esta rama y versiones futuras.
--   _reserve_creative_impl    → función interna compartida, permisos mínimos.
--
-- Sin pérdida de datos. Idempotente con respect a las columnas/tablas.

-- ── Función interna ─────────────────────────────────────────────────────────
create or replace function public._reserve_creative_impl(
  u uuid, c uuid, p uuid, k uuid, h text, cap int, m text
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  g  creative_generations;
  m_date date := date_trunc('month', timezone('UTC', now()))::date;
  n  int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  if not exists(select 1 from coupons where id = c and user_id = u) then
    return jsonb_build_object('error', 404);
  end if;
  if m is null or m not in ('compose','ai') then
    return jsonb_build_object('error', 400);
  end if;
  select count(*) into n from creative_usage where owner_id = u and period = m_date;
  select * into g from creative_generations where owner_id = u and request_key = k;
  if found then
    if g.photo_id <> p or g.offer_hash <> h or g.mode <> m then
      return jsonb_build_object('error', 409);
    end if;
    return jsonb_build_object('id', g.id, 'status', g.status, 'remaining', cap - n);
  end if;
  if n >= cap then return jsonb_build_object('error', 429); end if;
  insert into creative_generations(owner_id, coupon_id, photo_id, request_key,
      offer_hash, version, status, mode)
    values(u, c, p, k, h,
      (select coalesce(max(version), 0) + 1 from creative_generations where coupon_id = c),
      'pending', m)
    returning * into g;
  insert into creative_usage(generation_id, owner_id, period) values(g.id, u, m_date);
  return jsonb_build_object('id', g.id, 'fresh', true, 'remaining', cap - n);
end $$;
revoke all on function public._reserve_creative_impl(uuid,uuid,uuid,uuid,text,integer,text)
  from public, anon, authenticated;
grant execute on function public._reserve_creative_impl(uuid,uuid,uuid,uuid,text,integer,text)
  to service_role;

-- ── DROP firma 7 con DEFAULT ────────────────────────────────────────────────
-- Necesario porque ALTER no puede quitar un DEFAULT en PostgreSQL.
-- La firma 6 no depende directamente de la firma 7 (cada una tiene su propio
-- cuerpo en este momento), por lo que no hay dependencias de función-a-función
-- que bloqueen el DROP.
drop function if exists public.reserve_creative(uuid,uuid,uuid,uuid,text,integer,text);

-- ── Firma 6 args (compatible con main desplegado) ───────────────────────────
create or replace function public.reserve_creative(
  u uuid, c uuid, p uuid, k uuid, h text, cap int
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
begin
  return public._reserve_creative_impl(u, c, p, k, h, cap, 'compose');
end $$;
revoke all on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer)
  from public, anon, authenticated;
grant execute on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer)
  to service_role;

-- ── Firma 7 args SIN DEFAULT (desambigua PostgREST) ─────────────────────────
create function public.reserve_creative(
  u uuid, c uuid, p uuid, k uuid, h text, cap int, m text
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
begin
  return public._reserve_creative_impl(u, c, p, k, h, cap, m);
end $$;
revoke all on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer,text)
  from public, anon, authenticated;
grant execute on function public.reserve_creative(uuid,uuid,uuid,uuid,text,integer,text)
  to service_role;

commit;
