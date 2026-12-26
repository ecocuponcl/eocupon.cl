begin;

-- Iteración 02 · heartbeat del worker de video.
-- Sin un worker operativo no se aceptan trabajos: nada queda pendiente
-- indefinidamente y la cuota mensual no se consume en vano.

create table if not exists public.video_worker_heartbeats(
 worker_id text primary key,
 last_seen timestamptz not null default now()
);
alter table public.video_worker_heartbeats enable row level security;
revoke all on public.video_worker_heartbeats from anon, authenticated;
grant all on public.video_worker_heartbeats to service_role;

create or replace function public.video_worker_alive_v1(max_age_seconds integer default 180)
returns boolean language sql security invoker set search_path = '' as $$
  select exists(
    select 1 from public.video_worker_heartbeats
    where last_seen > now() - (coalesce(max_age_seconds,180) * interval '1 second')
  );
$$;
revoke all on function public.video_worker_alive_v1(integer) from public, anon, authenticated;
grant execute on function public.video_worker_alive_v1(integer) to service_role;

-- Marca como fallidos los trabajos huérfanos: en ejecución sin reporte por
-- más de dos horas, o en cola sin worker por más de 30 minutos.
create or replace function public.sweep_stale_video_jobs_v1()
returns integer language plpgsql security invoker set search_path = '' as $$
declare
 stale_running integer := 0;
 stale_queued integer := 0;
begin
 update public.video_jobs
    set status='failed',
        error_msg=left(coalesce(error_msg,'') || ' Worker sin reportes; trabajo liberado.',500),
        finished_at=now()
  where status='running'
    and started_at < now() - interval '2 hours';
 get diagnostics stale_running = row_count;
 update public.video_jobs
    set status='failed',
        error_msg=left(coalesce(error_msg,'') || ' Sin worker disponible; trabajo liberado.',500),
        finished_at=now()
  where status='queued'
    and created_at < now() - interval '30 minutes';
 get diagnostics stale_queued = row_count;
 return stale_running + stale_queued;
end $$;
revoke all on function public.sweep_stale_video_jobs_v1() from public, anon, authenticated;
grant execute on function public.sweep_stale_video_jobs_v1() to service_role;

-- La reserva exige un worker vivo: la creación pública se rechaza con 503
-- en vez de encolar un trabajo que nadie procesará.
create or replace function public.reserve_video_job_v1(
  p_owner uuid, p_coupon uuid, p_prompt text, p_image text, p_params jsonb, p_cap integer
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  job public.video_jobs%rowtype;
begin
  if p_cap is null or p_cap < 1 or p_cap > 10 or p_prompt is null
     or length(btrim(p_prompt)) not between 1 and 500
     or (p_image is not null and length(p_image) > 13981016)
     then return jsonb_build_object('error', 400); end if;
  if not public.video_worker_alive_v1(180) then
    return jsonb_build_object('error', 503);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 0));
  if not exists(select 1 from public.coupons where id = p_coupon and user_id = p_owner)
     then return jsonb_build_object('error', 404); end if;
  if exists(select 1 from public.video_jobs where owner_id = p_owner and status in ('queued','running'))
     then return jsonb_build_object('error', 409); end if;
  if (select count(*) from public.video_jobs where owner_id = p_owner
      and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC') >= p_cap
     then return jsonb_build_object('error', 429); end if;
  insert into public.video_jobs(owner_id,coupon_id,prompt,image_b64,params)
    values(p_owner,p_coupon,p_prompt,p_image,p_params) returning * into job;
  return jsonb_build_object('job', to_jsonb(job) - 'image_b64');
end $$;
revoke all on function public.reserve_video_job_v1(uuid,uuid,text,text,jsonb,integer) from public, anon, authenticated;
grant execute on function public.reserve_video_job_v1(uuid,uuid,text,text,jsonb,integer) to service_role;
commit;
