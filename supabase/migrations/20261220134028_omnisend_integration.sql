begin;

-- Provider links remain backend-only and use the existing encrypted secret.
alter table public.connect_accounts
  drop constraint if exists connect_accounts_provider_check;
alter table public.connect_accounts
  add constraint connect_accounts_provider_check
  check (provider in ('jumpseller', 'instagram', 'omnisend'));

-- Keep consumer email only when the consumer explicitly opts into email marketing.
alter table public.coupon_instances
  add column if not exists consumer_email text,
  add column if not exists email_marketing_opted_in_at timestamptz;

alter table public.coupon_instances
  drop constraint if exists coupon_instances_marketing_email_requires_consent;
alter table public.coupon_instances
  add constraint coupon_instances_marketing_email_requires_consent
  check (
    (consumer_email is null and email_marketing_opted_in_at is null)
    or (consumer_email is not null and email_marketing_opted_in_at is not null)
  );

create index if not exists coupon_instances_marketing_opt_in_idx
  on public.coupon_instances (coupon_id, email_marketing_opted_in_at)
  where consumer_email is not null;

commit;
