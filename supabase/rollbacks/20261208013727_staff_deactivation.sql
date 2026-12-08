-- Antes de ejecutar: volver a desplegar la función invite-employee anterior y retirar el frontend que usa is_active.
-- Atención: al quitar la columna, los empleados desactivados recuperan el acceso.
-- Para conservar la lista: select id,full_name from public.profiles where not is_active;
drop function public.set_staff_active(uuid,boolean);
drop trigger guard_self_deactivation on public.profiles;
drop function private.guard_self_deactivation();

do $do$
declare r record; def text;
begin
 for r in select * from (values
  ('private.actor_tenant()','where id = (select auth.uid()) and is_active','where id = (select auth.uid())'),
  ('private.actor_role()','where id = (select auth.uid()) and is_active','where id = (select auth.uid())'),
  ('private.open_cash_shift(uuid,numeric)','where id=auth.uid() and is_active;','where id=auth.uid();'),
  ('private.close_cash_shift(uuid,numeric,numeric,text)','where id=auth.uid() and is_active;','where id=auth.uid();'),
  ('private.record_cash_movement(uuid,uuid,text,numeric,text,numeric)','where id=auth.uid() and is_active;','where id=auth.uid();')
 ) as t(fn,old_text,new_text)
 loop
  def:=pg_get_functiondef(r.fn::regprocedure);
  if position(r.old_text in def)=0 then raise exception 'Texto no encontrado en %',r.fn; end if;
  execute replace(def,r.old_text,r.new_text);
 end loop;
end $do$;

alter table public.profiles drop column is_active;
