begin;

-- Un cupón admite un solo trabajo activo, pero puede tener varios históricos.
alter table public.video_jobs drop constraint video_jobs_owner_id_coupon_id_status_key;
create unique index video_jobs_one_active
  on public.video_jobs(owner_id, coupon_id) where status in ('queued','running');

-- Serializa las reservas por comercio y aplica la cuota antes de crear trabajos.
create function public.reserve_video_job_v1(
  p_owner uuid, p_coupon uuid, p_prompt text, p_image text, p_params jsonb, p_cap integer
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  job public.video_jobs%rowtype;
begin
  if p_cap is null or p_cap < 1 or p_cap > 10 or p_prompt is null
     or length(btrim(p_prompt)) not between 1 and 500
     or (p_image is not null and length(p_image) > 13981016)
     then return jsonb_build_object('error', 400); end if;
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
end;
$$;
revoke all on function public.reserve_video_job_v1(uuid,uuid,text,text,jsonb,integer) from public, anon, authenticated;
grant execute on function public.reserve_video_job_v1(uuid,uuid,text,text,jsonb,integer) to service_role;
commit;
