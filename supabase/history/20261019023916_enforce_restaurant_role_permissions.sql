create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create or replace function private.actor_tenant() returns uuid language sql stable security definer set search_path = '' as $f$
 select tenant_id from public.profiles where id = (select auth.uid())
$f$;
create or replace function private.actor_role() returns text language sql stable security definer set search_path = '' as $f$
 select role from public.profiles where id = (select auth.uid())
$f$;
revoke all on function private.actor_tenant(), private.actor_role() from public, anon;
grant execute on function private.actor_tenant(), private.actor_role() to authenticated;
create or replace function public.get_auth_tenant_id() returns uuid language sql stable security invoker set search_path = '' as $f$
 select private.actor_tenant()
$f$;
revoke all on function public.get_auth_tenant_id() from public, anon;
grant execute on function public.get_auth_tenant_id() to authenticated;

alter table public.orders add column cancellation_reason text, add column cancelled_at timestamptz, add column cancelled_by uuid references auth.users(id);
alter table public.order_items add column cancellation_reason text, add column cancelled_at timestamptz, add column cancelled_by uuid references auth.users(id);

create table public.operation_events (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 actor_id uuid references auth.users(id),
 entity text not null,
 entity_id uuid not null,
 operation text not null,
 reason text,
 before_data jsonb,
 after_data jsonb,
 created_at timestamptz not null default now()
);
alter table public.operation_events enable row level security;

-- Compound references prevent linking records across restaurants.
do $b$
declare t text; r record;
begin
 foreach t in array array['profiles','dining_tables','categories','products','modifier_groups','modifiers','product_modifier_groups','orders','order_items','order_item_modifiers','payments'] loop
  execute format('alter table public.%I add constraint %I unique (tenant_id,id)',t,t||'_tenant_id_id_key');
 end loop;
 for r in select * from (values
 ('products','category_id','categories'),('modifiers','group_id','modifier_groups'),
 ('product_modifier_groups','product_id','products'),('product_modifier_groups','modifier_group_id','modifier_groups'),
 ('orders','table_id','dining_tables'),('orders','waiter_id','profiles'),
 ('order_items','order_id','orders'),('order_items','product_id','products'),
 ('order_item_modifiers','order_item_id','order_items'),('order_item_modifiers','modifier_id','modifiers'),
 ('payments','order_id','orders')
 ) as refs(child,col,parent) loop
  execute format('alter table public.%I add constraint %I foreign key (tenant_id,%I) references public.%I(tenant_id,id)',r.child,r.child||'_'||r.col||'_tenant_fk',r.col,r.parent);
 end loop;
end $b$;

-- Replace every old broad public policy, retaining RLS.
do $b$
declare p record; t text;
begin
 for p in select tablename,policyname from pg_policies where schemaname='public' loop
  execute format('drop policy %I on public.%I',p.policyname,p.tablename);
 end loop;
 foreach t in array array['tenants','profiles','dining_tables','categories','products','modifier_groups','modifiers','product_modifier_groups','orders','order_items','order_item_modifiers','payments','print_jobs','operation_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $b$;

create policy tenants_read on public.tenants for select to authenticated using (id=(select private.actor_tenant()));
create policy tenants_update on public.tenants for update to authenticated using (id=(select private.actor_tenant()) and (select private.actor_role())='ADMIN') with check (id=(select private.actor_tenant()) and (select private.actor_role())='ADMIN');
grant update on public.tenants to authenticated;

create policy profiles_read on public.profiles for select to authenticated using (tenant_id=(select private.actor_tenant()) and (id=(select auth.uid()) or (select private.actor_role())='ADMIN'));
create policy profiles_admin on public.profiles for all to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='ADMIN') with check (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='ADMIN');
grant insert,update,delete on public.profiles to authenticated;

do $b$
declare t text;
begin
 foreach t in array array['dining_tables','categories','products','modifier_groups','modifiers','product_modifier_groups'] loop
  execute format('create policy staff_read on public.%I for select to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role()) in (''ADMIN'',''WAITER'',''CASHIER''))',t);
  execute format('create policy admin_manage on public.%I for all to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role())=''ADMIN'') with check (tenant_id=(select private.actor_tenant()) and (select private.actor_role())=''ADMIN'')',t);
  execute format('grant insert,update,delete on public.%I to authenticated',t);
 end loop;
end $b$;
create policy cashier_availability on public.products for update to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='CASHIER') with check (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='CASHIER');
create policy cashier_modifier_availability on public.modifiers for update to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='CASHIER') with check (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='CASHIER');

create policy orders_read on public.orders for select to authenticated using (tenant_id=(select private.actor_tenant()) and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and status='OPEN')));
create policy orders_create on public.orders for insert to authenticated with check (tenant_id=(select private.actor_tenant()) and status='OPEN' and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and waiter_id=(select auth.uid()))));
create policy orders_edit on public.orders for update to authenticated using (tenant_id=(select private.actor_tenant()) and status='OPEN' and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and waiter_id=(select auth.uid())))) with check (tenant_id=(select private.actor_tenant()) and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and waiter_id=(select auth.uid()) and status='OPEN')));
grant insert,update on public.orders to authenticated;

create function private.can_edit_order(target uuid) returns boolean language sql stable security invoker set search_path='' as $f$
 select exists(select 1 from public.orders where id=target and tenant_id=(select private.actor_tenant()) and status='OPEN' and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and waiter_id=(select auth.uid()))))
$f$;
create function private.can_edit_item(target uuid) returns boolean language sql stable security invoker set search_path='' as $f$
 select exists(select 1 from public.order_items where id=target and cancelled_at is null and status='PENDING' and private.can_edit_order(order_id))
$f$;
revoke all on function private.can_edit_order(uuid), private.can_edit_item(uuid) from public,anon;
grant execute on function private.can_edit_order(uuid), private.can_edit_item(uuid) to authenticated;

create policy items_read on public.order_items for select to authenticated using (tenant_id=(select private.actor_tenant()) and exists(select 1 from public.orders o where o.id=order_id));
create policy items_insert on public.order_items for insert to authenticated with check (tenant_id=(select private.actor_tenant()) and private.can_edit_order(order_id));
create policy items_update on public.order_items for update to authenticated using (tenant_id=(select private.actor_tenant()) and private.can_edit_order(order_id)) with check (tenant_id=(select private.actor_tenant()) and private.can_edit_order(order_id));
create policy items_delete on public.order_items for delete to authenticated using (tenant_id=(select private.actor_tenant()) and status='PENDING' and cancelled_at is null and private.can_edit_order(order_id));
grant insert,update,delete on public.order_items to authenticated;

create policy extras_read on public.order_item_modifiers for select to authenticated using (tenant_id=(select private.actor_tenant()) and exists(select 1 from public.order_items i where i.id=order_item_id));
create policy extras_manage on public.order_item_modifiers for all to authenticated using (tenant_id=(select private.actor_tenant()) and private.can_edit_item(order_item_id)) with check (tenant_id=(select private.actor_tenant()) and private.can_edit_item(order_item_id));
grant insert,update,delete on public.order_item_modifiers to authenticated;

create policy payments_read on public.payments for select to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role()) in ('ADMIN','CASHIER'));
create policy payments_insert on public.payments for insert to authenticated with check (tenant_id=(select private.actor_tenant()) and (select private.actor_role()) in ('ADMIN','CASHIER') and private.can_edit_order(order_id));
create policy payments_refund on public.payments for update to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='ADMIN') with check (tenant_id=(select private.actor_tenant()) and (select private.actor_role())='ADMIN');
grant insert,update on public.payments to authenticated;

create policy print_read on public.print_jobs for select to authenticated using (tenant_id=(select private.actor_tenant()) and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and destination in ('KITCHEN','BAR'))));
create policy print_request on public.print_jobs for insert to authenticated with check (tenant_id=(select private.actor_tenant()) and status='PENDING' and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and destination in ('KITCHEN','BAR'))));
grant insert on public.print_jobs to authenticated;
create policy events_read on public.operation_events for select to authenticated using (tenant_id=(select private.actor_tenant()) and (select private.actor_role()) in ('ADMIN','CASHIER'));

-- Changes to sensitive columns require more than row visibility.
create function private.guard_changes() returns trigger language plpgsql security invoker set search_path='' as $f$
declare actor text := private.actor_role(); old_json jsonb; new_json jsonb; parent public.orders; item public.order_items;
begin
 if TG_OP='UPDATE' then
  if new.id is distinct from old.id or new.tenant_id is distinct from old.tenant_id then raise exception 'Identity and restaurant cannot be changed' using errcode='42501'; end if;
  if (to_jsonb(new)->'created_at') is distinct from (to_jsonb(old)->'created_at') then raise exception 'Creation date is immutable' using errcode='42501'; end if;
 end if;
 old_json := case when TG_OP='INSERT' then null else to_jsonb(old) end;
 new_json := case when TG_OP='DELETE' then null else to_jsonb(new) end;
 if TG_TABLE_NAME='profiles' and TG_OP in ('UPDATE','DELETE') then
  if old.id=auth.uid() and (TG_OP='DELETE' or new.role is distinct from old.role) then raise exception 'Cannot remove or change your own administrator role' using errcode='42501'; end if;
 end if;
 if TG_TABLE_NAME in ('products','modifiers') and actor='CASHIER' and TG_OP='UPDATE' and (new_json-'is_available') is distinct from (old_json-'is_available') then
  raise exception 'Cashiers may only change availability' using errcode='42501';
 end if;
 if TG_TABLE_NAME='orders' then
  if TG_OP='INSERT' then
   if new.status<>'OPEN' or new.subtotal<>0 or new.tip_amount<>0 or new.total_amount<>0 or new.cancelled_at is not null or new.cancelled_by is not null or new.cancellation_reason is not null then raise exception 'New orders must be open and empty' using errcode='42501'; end if;
  else
   if old.status<>'OPEN' then raise exception 'Finalized orders are immutable' using errcode='42501'; end if;
   if new.waiter_id is distinct from old.waiter_id or new.table_id is distinct from old.table_id then
    if actor not in ('ADMIN','CASHIER') then raise exception 'Only supervisors may reassign orders' using errcode='42501'; end if;
   end if;
   -- Totals will be written by the transactional order/payment functions, not by clients.
   if (new.subtotal,new.total_amount) is distinct from (old.subtotal,old.total_amount) and pg_trigger_depth()=1 then raise exception 'Totals are calculated by the server' using errcode='42501'; end if;
   if new.tip_amount<0 then raise exception 'Invalid tip'; end if;
   if new.tip_amount is distinct from old.tip_amount then
    if actor not in ('ADMIN','CASHIER') then raise exception 'Only supervisors may change tips' using errcode='42501'; end if;
    new.total_amount:=new.subtotal+new.tip_amount;
   end if;
   if new.status='CANCELLED' then
    if actor not in ('ADMIN','CASHIER') or nullif(btrim(new.cancellation_reason),'') is null then raise exception 'Cancellation requires supervisor and reason' using errcode='42501'; end if;
    if exists(select 1 from public.payments where order_id=old.id and status='COMPLETED') then raise exception 'Refund payments before cancellation'; end if;
    new.cancelled_at:=now(); new.cancelled_by:=auth.uid();
   elsif (new.cancelled_at,new.cancelled_by,new.cancellation_reason) is distinct from (old.cancelled_at,old.cancelled_by,old.cancellation_reason) then raise exception 'Cancellation metadata is server managed' using errcode='42501';
   end if;
   if new.status='CLOSED' and (actor not in ('ADMIN','CASHIER') or new.total_amount<=0 or (select coalesce(sum(amount),0) from public.payments where order_id=old.id and status='COMPLETED')<>new.total_amount) then raise exception 'Closing requires full payment' using errcode='42501'; end if;
  end if;
 end if;
 if TG_TABLE_NAME='order_items' then
  select * into parent from public.orders where id=coalesce(new.order_id,old.order_id) for update;
  if parent.status is distinct from 'OPEN' then raise exception 'Order must be open' using errcode='42501'; end if;
  if TG_OP='INSERT' then
   if new.status<>'PENDING' or new.cancelled_at is not null or new.cancelled_by is not null or new.cancellation_reason is not null then raise exception 'Invalid initial item state' using errcode='42501'; end if;
  elsif TG_OP='UPDATE' then
   if new.order_id is distinct from old.order_id or old.cancelled_at is not null then raise exception 'Cannot move or edit cancelled lines' using errcode='42501'; end if;
   if new.cancellation_reason is distinct from old.cancellation_reason then
    if actor not in ('ADMIN','CASHIER') or nullif(btrim(new.cancellation_reason),'') is null then raise exception 'Cancellation requires supervisor and reason' using errcode='42501'; end if;
    if (new_json-array['cancellation_reason','cancelled_at','cancelled_by']) is distinct from (old_json-array['cancellation_reason','cancelled_at','cancelled_by']) then raise exception 'Cancel without changing the line'; end if;
    new.cancelled_at:=now(); new.cancelled_by:=auth.uid();
   elsif (new.cancelled_at,new.cancelled_by) is distinct from (old.cancelled_at,old.cancelled_by) then raise exception 'Cancellation metadata is server managed' using errcode='42501';
   elsif old.status<>'PENDING' then
    if (new_json-'status') is distinct from (old_json-'status') or old.status<>'SENT' or new.status<>'SERVED' then raise exception 'Sent lines can only be served or cancelled' using errcode='42501'; end if;
   elsif new.status not in ('PENDING','SENT') then raise exception 'Invalid line transition' using errcode='42501';
   end if;
  end if;
  if TG_OP='INSERT' or (TG_OP='UPDATE' and old.status='PENDING' and new.cancelled_at is null) then
   select price into new.unit_price from public.products where id=new.product_id and tenant_id=new.tenant_id and is_available is true;
   if not found then raise exception 'Product is not available'; end if;
  end if;
 end if;
 if TG_TABLE_NAME='order_item_modifiers' and TG_OP<>'DELETE' then
  select * into item from public.order_items where id=new.order_item_id for update;
  if item.status is distinct from 'PENDING' or item.cancelled_at is not null then raise exception 'Only pending lines accept modifier changes' using errcode='42501'; end if;
  if TG_OP='UPDATE' and new.order_item_id<>old.order_item_id then raise exception 'Cannot move modifiers' using errcode='42501'; end if;
  select m.name,m.extra_price into new.name,new.extra_price from public.modifiers m join public.product_modifier_groups pm on pm.modifier_group_id=m.group_id and pm.product_id=item.product_id where m.id=new.modifier_id and m.tenant_id=new.tenant_id and m.is_available is true;
  if not found then raise exception 'Modifier does not belong to this product'; end if;
 end if;
 if TG_TABLE_NAME='payments' then
  if TG_OP='INSERT' then
   select * into parent from public.orders where id=new.order_id for update;
   if parent.status is distinct from 'OPEN' or new.status<>'COMPLETED' or new.amount > parent.total_amount-(select coalesce(sum(amount),0) from public.payments where order_id=new.order_id and status='COMPLETED') then raise exception 'Invalid payment or remaining balance'; end if;
  else
   if actor<>'ADMIN' or old.status<>'COMPLETED' or new.status<>'REFUNDED' or (new_json-'status') is distinct from (old_json-'status') then raise exception 'Only administrator may refund; payment data is immutable' using errcode='42501'; end if;
  end if;
 end if;
 if TG_OP='DELETE' then return old; end if;
 return new;
end $f$;
revoke all on function private.guard_changes() from public,anon,authenticated;
do $b$
declare t text;
begin
 foreach t in array array['profiles','products','modifiers','orders','order_items','order_item_modifiers','payments'] loop
  execute format('create trigger guard_changes before insert or update or delete on public.%I for each row execute function private.guard_changes()',t);
 end loop;
end $b$;

create function private.audit_operation() returns trigger language plpgsql security definer set search_path='' as $f$
declare row_data jsonb:=case when TG_OP='DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
 insert into public.operation_events(tenant_id,actor_id,entity,entity_id,operation,reason,before_data,after_data)
 values ((row_data->>'tenant_id')::uuid,auth.uid(),TG_TABLE_NAME,(row_data->>'id')::uuid,TG_OP,row_data->>'cancellation_reason',case when TG_OP<>'INSERT' then to_jsonb(old) end,case when TG_OP<>'DELETE' then to_jsonb(new) end);
 return null;
end $f$;
revoke all on function private.audit_operation() from public,anon,authenticated;
do $b$
declare t text;
begin
 foreach t in array array['orders','order_items','payments'] loop
  execute format('create trigger audit_operation after insert or update or delete on public.%I for each row execute function private.audit_operation()',t);
 end loop;
end $b$;

create function private.recalculate_order() returns trigger language plpgsql security definer set search_path='' as $f$
declare target uuid; subtotal_value numeric;
begin
 if TG_TABLE_NAME='order_items' then target:=case when TG_OP='DELETE' then old.order_id else new.order_id end;
 else select order_id into target from public.order_items where id=case when TG_OP='DELETE' then old.order_item_id else new.order_item_id end;
 end if;
 if target is null then return null; end if;
 perform 1 from public.orders where id=target for update;
 select coalesce(sum(i.quantity*(i.unit_price+coalesce((select sum(m.extra_price) from public.order_item_modifiers m where m.order_item_id=i.id),0))),0)
 into subtotal_value from public.order_items i where i.order_id=target and i.cancelled_at is null;
 update public.orders set subtotal=subtotal_value,total_amount=subtotal_value+tip_amount where id=target;
 return null;
end $f$;
revoke all on function private.recalculate_order() from public,anon,authenticated;
create trigger recalculate_order after insert or update or delete on public.order_items for each row execute function private.recalculate_order();
create trigger recalculate_order after insert or update or delete on public.order_item_modifiers for each row execute function private.recalculate_order();
create unique index orders_one_open_per_table on public.orders(tenant_id,table_id) where status='OPEN';

create policy request_bill on public.dining_tables for update to authenticated using (
 tenant_id=(select private.actor_tenant()) and exists(select 1 from public.orders o where o.table_id=dining_tables.id and private.can_edit_order(o.id))
) with check (tenant_id=(select private.actor_tenant()));
create function private.guard_table_status() returns trigger language plpgsql security invoker set search_path='' as $f$
begin
 if private.actor_role()<>'ADMIN' and pg_trigger_depth()=1 then
  if (to_jsonb(new)-'status') is distinct from (to_jsonb(old)-'status') or new.status<>'BILL_REQUESTED' then raise exception 'Only bill requests may be changed by staff' using errcode='42501'; end if;
 end if;
 return new;
end $f$;
revoke all on function private.guard_table_status() from public,anon,authenticated;
create trigger guard_table_status before update on public.dining_tables for each row execute function private.guard_table_status();
create function private.sync_table_status() returns trigger language plpgsql security definer set search_path='' as $f$
begin
 if TG_OP='UPDATE' and old.table_id<>new.table_id then
  update public.dining_tables set status='AVAILABLE' where id=old.table_id;
 end if;
 if TG_OP='INSERT' or new.status is distinct from old.status or new.table_id is distinct from old.table_id then
  update public.dining_tables set status=case when new.status='OPEN' then 'OCCUPIED' else 'AVAILABLE' end where id=new.table_id;
 end if;
 return null;
end $f$;
revoke all on function private.sync_table_status() from public,anon,authenticated;
create trigger sync_table_status after insert or update on public.orders for each row execute function private.sync_table_status();
