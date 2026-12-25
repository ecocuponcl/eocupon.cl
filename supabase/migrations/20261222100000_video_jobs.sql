begin;

-- Tabla de trabajos de generación de video con Wan 2.2.
-- El notebook de Kaggle la consulta por polling y actualiza el estado.
-- Ecocupon escribe jobs y los sirve a Creative.

create table public.video_jobs (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users on delete cascade,
  coupon_id    uuid not null references public.coupons on delete cascade,
  -- Prompt de texto para el video
  prompt       text not null,
  -- Imagen de producto codificada en base64 (opcional, ≤10 MiB antes de codificar)
  image_b64    text,
  -- Parámetros opcionales de generación (frames, fps, size)
  params       jsonb not null default '{}',
  -- Estado de la máquina: queued → running → done | failed
  status       text not null default 'queued'
                 check(status in ('queued','running','done','failed')),
  -- Ruta del MP4 compuesto en creative-private: {owner_id}/{id}/video.mp4
  video_path   text,
  -- Mensaje de error si status=failed
  error_msg    text,
  -- Nodo que tomó el job (identificador del notebook session / pod)
  worker_id    text,
  -- Tiempos de vida del job
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  -- Idempotencia: un cupón no puede tener dos jobs activos al mismo tiempo
  unique(owner_id, coupon_id, status) deferrable initially deferred
);

-- Índice para el notebook: obtiene el siguiente trabajo en cola
create index video_jobs_queued on public.video_jobs(created_at)
  where status = 'queued';

-- Habilitar RLS; solo service_role opera esta tabla
alter table public.video_jobs enable row level security;
revoke all on public.video_jobs from public, anon, authenticated;
grant all on public.video_jobs to service_role;

-- Bucket para los MP4 generados (reutiliza creative-private ya existente)
-- No se crea un bucket nuevo; solo se documenta el path:
--   creative-private/{owner_id}/{job_id}/video.mp4

commit;
