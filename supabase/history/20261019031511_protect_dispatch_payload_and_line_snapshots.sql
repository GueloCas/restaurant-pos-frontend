revoke insert on public.print_jobs from authenticated;
grant insert(tenant_id,destination,status,payload) on public.print_jobs to authenticated;
create or replace function private.guard_changes() returns trigger language plpgsql security invoker set search_path='' as $f$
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
   if new.total_amount < (select coalesce(sum(amount),0) from public.payments where order_id=old.id and status='COMPLETED') then raise exception 'Order total cannot be below collected payments'; end if;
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
   elsif old.status='PENDING' and new.status='SENT' then
    if (new_json-'status') is distinct from (old_json-'status') then raise exception 'Send without changing line content' using errcode='42501'; end if;
   elsif old.status<>'PENDING' then
    if (new_json-'status') is distinct from (old_json-'status') or old.status<>'SENT' or new.status<>'SERVED' then raise exception 'Sent lines can only be served or cancelled' using errcode='42501'; end if;
   elsif new.status not in ('PENDING','SENT') then raise exception 'Invalid line transition' using errcode='42501';
   end if;
  end if;
  if TG_OP='INSERT' or (TG_OP='UPDATE' and old.status='PENDING' and new.status='PENDING' and new.cancelled_at is null) then
   select price into new.unit_price from public.products where id=new.product_id and tenant_id=new.tenant_id and is_available is true;
   if not found then raise exception 'Product is not available'; end if;
  end if;
 end if;
 if TG_TABLE_NAME='order_item_modifiers' then
  -- A parent deletion has already passed its own RLS/guard checks. Its cascading extras no longer have a visible parent.
  if TG_OP='DELETE' and pg_trigger_depth()>1 and not exists(select 1 from public.order_items where id=old.order_item_id) then return old; end if;
  select * into parent from public.orders where id=(select order_id from public.order_items where id=case when TG_OP='DELETE' then old.order_item_id else new.order_item_id end) for update;
  if parent.status is distinct from 'OPEN' then raise exception 'Order must be open' using errcode='42501'; end if;
  select * into item from public.order_items where id=case when TG_OP='DELETE' then old.order_item_id else new.order_item_id end for update;
  if item.status is distinct from 'PENDING' or item.cancelled_at is not null then raise exception 'Only pending lines accept modifier changes' using errcode='42501'; end if;
  if TG_OP='DELETE' then return old; end if;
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
