create function private.guard_table_configuration() returns trigger language plpgsql security invoker set search_path='' as $f$
begin
 if new.id is distinct from old.id or new.tenant_id is distinct from old.tenant_id or new.created_at is distinct from old.created_at then raise exception 'Table identity is immutable' using errcode='42501'; end if;
 if new.table_number is distinct from old.table_number or new.zone is distinct from old.zone then
  if old.status<>'AVAILABLE' or exists(select 1 from public.orders where table_id=old.id and tenant_id=old.tenant_id and status='OPEN') then raise exception 'TABLE_IN_USE'; end if;
 end if;
 return new;
end $f$;
revoke all on function private.guard_table_configuration() from public,anon,authenticated;
create trigger guard_table_configuration before update on public.dining_tables for each row execute function private.guard_table_configuration();
create trigger audit_table_changes after insert or update on public.dining_tables for each row execute function private.audit_operation();

create function public.save_dining_table(p_table_id uuid,p_table_number text,p_zone text,p_expected_number text,p_expected_zone text) returns uuid
language plpgsql security invoker set search_path='' as $f$
declare tenant uuid:=private.actor_tenant(); previous public.dining_tables;
begin
 if auth.uid() is null or tenant is null or coalesce(private.actor_role(),'')<>'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
 if p_table_id is null or p_table_number is null or p_zone is null or length(btrim(p_table_number)) not between 1 and 20 or length(btrim(p_zone)) not between 1 and 60 then raise exception 'INVALID_TABLE'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_table_id::text,0));
 select * into previous from public.dining_tables where id=p_table_id and tenant_id=tenant for update;
 if found then
  if previous.table_number=btrim(p_table_number) and previous.zone=btrim(p_zone) then return previous.id; end if;
  if p_expected_number is distinct from previous.table_number or p_expected_zone is distinct from previous.zone then raise exception 'TABLE_CHANGED'; end if;
  if previous.status<>'AVAILABLE' or exists(select 1 from public.orders where table_id=p_table_id and tenant_id=tenant and status='OPEN') then raise exception 'TABLE_IN_USE'; end if;
  update public.dining_tables set table_number=btrim(p_table_number),zone=btrim(p_zone) where id=p_table_id and tenant_id=tenant;
 else
  if p_expected_number is not null or p_expected_zone is not null then raise exception 'TABLE_CHANGED'; end if;
  insert into public.dining_tables(id,tenant_id,table_number,zone,status) values(p_table_id,tenant,btrim(p_table_number),btrim(p_zone),'AVAILABLE');
 end if;
 return p_table_id;
end $f$;
revoke all on function public.save_dining_table(uuid,text,text,text,text) from public,anon;
grant execute on function public.save_dining_table(uuid,text,text,text,text) to authenticated;

create function public.reconcile_dining_table(p_table_id uuid) returns text language plpgsql security invoker set search_path='' as $f$
declare tenant uuid:=private.actor_tenant(); previous public.dining_tables; next_status text;
begin
 if auth.uid() is null or tenant is null or coalesce(private.actor_role(),'')<>'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_table_id::text,0));
 select * into previous from public.dining_tables where id=p_table_id and tenant_id=tenant for update;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 if exists(select 1 from public.orders where table_id=p_table_id and tenant_id=tenant and status='OPEN') then
  next_status:=case when previous.status='BILL_REQUESTED' then 'BILL_REQUESTED' else 'OCCUPIED' end;
 else next_status:='AVAILABLE'; end if;
 if previous.status<>next_status then update public.dining_tables set status=next_status where id=p_table_id and tenant_id=tenant; end if;
 return next_status;
end $f$;
revoke all on function public.reconcile_dining_table(uuid) from public,anon;
grant execute on function public.reconcile_dining_table(uuid) to authenticated;
