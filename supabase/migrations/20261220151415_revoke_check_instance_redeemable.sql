-- 20261220150000_revoke_check_instance_redeemable.sql
--
-- Cierra la exposición de PII en public.check_instance_redeemable(uuid, text):
-- la función corre con SECURITY DEFINER, era ejecutable por `authenticated`
-- sin validar que el cupón pertenezca a `auth.uid()` y devolvía nombre y
-- teléfono del consumidor. El flujo de validación (/api/redeem) ya realiza la
-- consulta y el chequeo de dueño directamente desde el servidor con service_role.

begin;

revoke execute on function public.check_instance_redeemable(uuid, text)
  from public, anon, authenticated;

grant execute on function public.check_instance_redeemable(uuid, text)
  to service_role;

commit;
