-- Fase 2: nombres de los compañeros para todos los roles.
-- La RLS de profiles solo deja a mesero y cajero leer su propio perfil, así que la lectura necesita
-- SECURITY DEFINER. Va en private (como las demás funciones definer del proyecto) y devuelve solo
-- id, nombre, rol y estado del restaurante de quien llama: sin correos ni otros datos personales.
-- Un usuario inactivo o sin perfil no recibe filas.
create function private.staff_directory()
returns table (id uuid, full_name text, role text, is_active boolean)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.role, p.is_active
  from public.profiles p
  where p.tenant_id = private.actor_tenant()
  order by p.full_name, p.id
$$;

revoke all on function private.staff_directory() from public, anon;
grant execute on function private.staff_directory() to authenticated;

create function public.staff_directory()
returns table (id uuid, full_name text, role text, is_active boolean)
language sql stable
set search_path = ''
as $$
  select d.id, d.full_name, d.role, d.is_active from private.staff_directory() d order by d.full_name, d.id
$$;

revoke all on function public.staff_directory() from public, anon;
grant execute on function public.staff_directory() to authenticated, service_role;
