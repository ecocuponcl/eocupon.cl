-- 0022_program_leads_ciudadano.sql
-- Abre el registro de vecinos del programa SDR. Un ciudadano no tiene
-- organización, así que se amplía el check de `rol` y se permite
-- `organizacion` nula para ese caso.
begin;

alter table public.program_leads
  drop constraint if exists program_leads_rol_check;

alter table public.program_leads
  add constraint program_leads_rol_check
  check (rol in ('municipio','marca','empresa','comercio','ciudadano'));

alter table public.program_leads
  alter column organizacion drop not null;

commit;