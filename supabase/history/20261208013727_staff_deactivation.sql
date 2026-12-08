-- Desactivar y reactivar empleados sin borrarlos.
alter table public.profiles add column is_active boolean not null default true;

-- Un usuario inactivo deja de tener restaurante y rol (RLS) y no puede operar la caja.
do $do$
declare r record; def text;
begin
 for r in select * from (values
  ('private.actor_tenant()','where id = (select auth.uid())','where id = (select auth.uid()) and is_active'),
  ('private.actor_role()','where id = (select auth.uid())','where id = (select auth.uid()) and is_active'),
  ('private.open_cash_shift(uuid,numeric)','where id=auth.uid();','where id=auth.uid() and is_active;'),
  ('private.close_cash_shift(uuid,numeric,numeric,text)','where id=auth.uid();','where id=auth.uid() and is_active;'),
  ('private.record_cash_movement(uuid,uuid,text,numeric,text,numeric)','where id=auth.uid();','where id=auth.uid() and is_active;')
 ) as t(fn,old_text,new_text)
 loop
  def:=pg_get_functiondef(r.fn::regprocedure);
  if (length(def)-length(replace(def,r.old_text,'')))<>length(r.old_text) then
   raise exception 'Se esperaba una sola coincidencia en %',r.fn;
  end if;
  execute replace(def,r.old_text,r.new_text);
 end loop;
end $do$;

-- Nadie puede desactivarse a sí mismo, tampoco con un update directo.
create function private.guard_self_deactivation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.id=auth.uid() and not new.is_active then
  raise exception 'OWN_ACCOUNT' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.guard_self_deactivation() from public;

create trigger guard_self_deactivation
before update of is_active on public.profiles
for each row execute function private.guard_self_deactivation();

create function public.set_staff_active(p_id uuid,p_active boolean) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if private.actor_role() is distinct from 'ADMIN' then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text || ':staff',0));
 -- Se vuelve a comprobar: otro administrador pudo desactivar a este mientras esperaba el bloqueo.
 if private.actor_role() is distinct from 'ADMIN' or p_active is null then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
 update public.profiles set is_active=p_active where id=p_id and tenant_id=private.actor_tenant();
 if not found then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
end $$;
revoke all on function public.set_staff_active(uuid,boolean) from public,anon;
grant execute on function public.set_staff_active(uuid,boolean) to authenticated;
