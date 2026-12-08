create table private.dispatch_requests (
 id uuid primary key,
 tenant_id uuid not null references public.tenants(id),
 order_id uuid not null references public.orders(id),
 actor_id uuid not null references auth.users(id),
 item_ids uuid[] not null,
 result jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
revoke all on private.dispatch_requests from public,anon,authenticated;
alter table public.print_jobs add column order_id uuid, add column dispatch_id uuid references private.dispatch_requests(id);
alter table public.print_jobs add constraint print_jobs_order_tenant_fk foreign key(tenant_id,order_id) references public.orders(tenant_id,id);
create unique index print_jobs_dispatch_destination on public.print_jobs(dispatch_id,destination) where dispatch_id is not null;
create index print_jobs_order_lookup on public.print_jobs(tenant_id,order_id,created_at);

create function private.dispatch_order(p_order_id uuid,p_request_id uuid,p_item_ids uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare tenant uuid:=private.actor_tenant(); actor uuid:=auth.uid(); actor_role text:=private.actor_role(); parent public.orders;
 previous private.dispatch_requests; ids uuid[]; item record; grp record; selected_count integer; response jsonb; sent_at timestamptz:=now();
begin
 if tenant is null or actor is null or actor_role not in ('ADMIN','WAITER','CASHIER') then raise exception 'Access denied' using errcode='42501'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=tenant for update;
 if not found or (actor_role='WAITER' and parent.waiter_id is distinct from actor) then raise exception 'Access denied' using errcode='42501'; end if;
 if p_request_id is null or p_item_ids is null or cardinality(p_item_ids)<1 or cardinality(p_item_ids)>1000 or array_position(p_item_ids,null) is not null then raise exception 'Invalid dispatch'; end if;
 select array_agg(x order by x) into ids from unnest(p_item_ids) x;
 if cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise exception 'Duplicate dispatch item'; end if;
 select * into previous from private.dispatch_requests where id=p_request_id;
 if found then
  if previous.order_id<>p_order_id or previous.tenant_id<>tenant or previous.item_ids<>ids then raise exception 'REQUEST_CONFLICT'; end if;
  return previous.result;
 end if;
 if parent.status<>'OPEN' then raise exception 'ORDER_NOT_OPEN'; end if;
 perform 1 from public.order_items where id=any(ids) and order_id=p_order_id and tenant_id=tenant and status='PENDING' and cancelled_at is null order by id for update;
 if (select count(*) from public.order_items where id=any(ids) and order_id=p_order_id and tenant_id=tenant and status='PENDING' and cancelled_at is null)<>cardinality(ids) then raise exception 'PENDING_ITEMS_CHANGED'; end if;
 for item in select i.id,i.product_id from public.order_items i where i.id=any(ids) loop
  if not exists(select 1 from public.products p join public.categories c on c.id=p.category_id and c.tenant_id=tenant where p.id=item.product_id and p.tenant_id=tenant and p.is_available is true and c.print_destination in ('KITCHEN','BAR')) then raise exception 'PRODUCT_UNAVAILABLE'; end if;
  if exists(select 1 from public.order_item_modifiers x left join public.modifiers m on m.id=x.modifier_id and m.tenant_id=tenant left join public.product_modifier_groups pg on pg.product_id=item.product_id and pg.modifier_group_id=m.group_id and pg.tenant_id=tenant where x.order_item_id=item.id and (m.id is null or m.is_available is not true or pg.product_id is null)) then raise exception 'MODIFIER_UNAVAILABLE'; end if;
  for grp in select g.* from public.modifier_groups g join public.product_modifier_groups pg on pg.modifier_group_id=g.id and pg.tenant_id=tenant where pg.product_id=item.product_id loop
   select count(*) into selected_count from public.order_item_modifiers x join public.modifiers m on m.id=x.modifier_id where x.order_item_id=item.id and m.group_id=grp.id;
   if selected_count<grp.min_selections or selected_count>grp.max_selections then raise exception 'INVALID_SELECTION: %',grp.name; end if;
  end loop;
 end loop;
 insert into private.dispatch_requests(id,tenant_id,order_id,actor_id,item_ids) values(p_request_id,tenant,p_order_id,actor,ids);
 update public.order_items set status='SENT' where id=any(ids) and order_id=p_order_id and tenant_id=tenant;
 insert into public.print_jobs(tenant_id,order_id,dispatch_id,destination,status,payload)
 select tenant,p_order_id,p_request_id,c.print_destination,'PENDING',
 jsonb_build_object('version',1,'kind','ORDER','dispatch_id',p_request_id,'order_id',p_order_id,'table_number',dt.table_number,'zone',dt.zone,'sent_at',sent_at,'sent_by',actor,
 'items',jsonb_agg(jsonb_build_object('id',i.id,'name',p.name,'quantity',i.quantity,'unit_price',i.unit_price,'notes',i.notes,
 'modifiers',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'extra_price',x.extra_price) order by x.id) from public.order_item_modifiers x where x.order_item_id=i.id),'[]'::jsonb)) order by i.created_at,i.id))
 from public.order_items i join public.products p on p.id=i.product_id and p.tenant_id=tenant
 join public.categories c on c.id=p.category_id and c.tenant_id=tenant
 join public.dining_tables dt on dt.id=parent.table_id and dt.tenant_id=tenant
 where i.id=any(ids) and i.order_id=p_order_id and i.tenant_id=tenant
 group by c.print_destination,dt.table_number,dt.zone;
 select jsonb_build_object('dispatch_id',p_request_id,'item_count',cardinality(ids),'jobs',jsonb_agg(jsonb_build_object('id',id,'destination',destination,'status',status) order by destination)) into response from public.print_jobs where dispatch_id=p_request_id;
 if response->'jobs'='null'::jsonb then raise exception 'No print destination'; end if;
 update private.dispatch_requests set result=response where id=p_request_id;
 return response;
end $f$;
revoke all on function private.dispatch_order(uuid,uuid,uuid[]) from public,anon;
grant execute on function private.dispatch_order(uuid,uuid,uuid[]) to authenticated;
create function public.send_order_items(p_order_id uuid,p_request_id uuid,p_item_ids uuid[]) returns jsonb
language sql security invoker set search_path='' as $f$
 select private.dispatch_order(p_order_id,p_request_id,p_item_ids)
$f$;
revoke all on function public.send_order_items(uuid,uuid,uuid[]) from public,anon;
grant execute on function public.send_order_items(uuid,uuid,uuid[]) to authenticated;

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
