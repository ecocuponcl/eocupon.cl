-- 20270101140000_tighten_redemptions_grants.sql
--
-- Revoca grants innecesarios de anon en redemptions.
-- La policy RLS con check (redeemed_by = auth.uid()) bloquea cualquier INSERT
-- anónimo, pero mantener el grant abre surface de ataque si RLS se desactiva
-- accidentalmente o se añade una nueva policy permisiva.
--
-- Los canjes se insertan exclusivamente vía service role (admin) o autenticado
-- en la RPC redeem_coupon / en el handler /api/redeem.
--
-- Idempotente: REVOKE es seguro aunque el grant no exista.

begin;

revoke insert, update, delete, truncate, references, trigger
  on public.redemptions
  from anon;

-- Dejar solo select para anon (necesario para que RLS evalúe policies de SELECT,
-- pero sin las policies de SELECT para anon en esta tabla, tampoco se necesita).
-- La auditoria confirmó que no hay policy SELECT para anon en redemptions.
revoke select on public.redemptions from anon;

commit;
