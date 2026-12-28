-- =============================================================================
-- 20261228120000_fix_handle_new_user_business_name.sql
--
-- Defecto de onboarding: handle_new_user no copiaba business_name del
-- raw_user_meta_data al perfil. El campo se pasaba correctamente desde
-- app/auth/registro/page.tsx via supabase.auth.signUp({ data: { business_name } })
-- pero el trigger lo ignoraba.
--
-- Fix: leer new.raw_user_meta_data->>'business_name' y guardarlo en el perfil.
-- También se agrega un UPDATE en el ON CONFLICT para que si el perfil ya
-- existe (registro Google previo), se actualice business_name si está vacío.
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  insert into public.profiles (id, email, business_name, trial_ends_at)
  values (
    new.id,
    new.email,
    nullif(trim(new.raw_user_meta_data->>'business_name'), ''),
    now() + interval '7 days'
  )
  on conflict (id) do update
    set business_name = coalesce(
          excluded.business_name,
          public.profiles.business_name
        ),
        email = excluded.email;

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Trigger on auth.users INSERT: crea o actualiza el perfil público.
   Copia business_name desde raw_user_meta_data (pasado por signUp).
   ON CONFLICT actualiza business_name solo si el perfil no tenía uno (registro Google + email posterior).';
