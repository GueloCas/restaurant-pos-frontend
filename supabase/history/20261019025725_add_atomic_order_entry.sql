create function public.open_table_order(p_table_id uuid) returns uuid language plpgsql security invoker set search_path='' as $f$
declare tenant uuid:=private.actor_tenant(); target public.dining_tables; result uuid;
begin
 if auth.uid() is null or private.actor_role() not in ('ADMIN','WAITER','CASHIER') or tenant is null then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_table_id::text,0));
 select * into target from public.dining_tables where id=p_table_id and tenant_id=tenant;
 if not found then raise exception 'Table not found' using errcode='42501'; end if;
 select id into result from public.orders where table_id=p_table_id and tenant_id=tenant and status='OPEN';
 if found then return result; end if;
 if target.status<>'AVAILABLE' then raise exception 'TABLE_NOT_AVAILABLE'; end if;
 insert into public.orders(tenant_id,table_id,waiter_id) values(tenant,p_table_id,auth.uid()) returning id into result;
 return result;
end $f$;
revoke all on function public.open_table_order(uuid) from public,anon;
grant execute on function public.open_table_order(uuid) to authenticated;

create function public.add_order_item(p_order_id uuid,p_product_id uuid,p_quantity integer,p_notes text,p_modifier_ids uuid[],p_item_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $f$
declare tenant uuid:=private.actor_tenant(); parent public.orders; existing public.order_items; grp record; chosen integer;
begin
 if tenant is null or auth.uid() is null or not private.can_edit_order(p_order_id) then raise exception 'Access denied' using errcode='42501'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=tenant and status='OPEN' for update;
 if not found then raise exception 'Order unavailable' using errcode='42501'; end if;
 if p_item_id is null or p_quantity is null or p_quantity<1 or p_quantity>99 or length(coalesce(p_notes,''))>500 or p_modifier_ids is null then raise exception 'Invalid order item'; end if;
 select * into existing from public.order_items where id=p_item_id;
 if found then
  if existing.order_id<>p_order_id or existing.product_id<>p_product_id or existing.quantity<>p_quantity or existing.notes is distinct from nullif(btrim(p_notes),'') or existing.cancelled_at is not null
   or (select coalesce(array_agg(modifier_id order by modifier_id),'{}'::uuid[]) from public.order_item_modifiers where order_item_id=p_item_id) is distinct from (select coalesce(array_agg(x order by x),'{}'::uuid[]) from unnest(p_modifier_ids) x)
   then raise exception 'REQUEST_CONFLICT'; end if;
  return p_item_id;
 end if;
 if cardinality(p_modifier_ids)<>(select count(distinct x) from unnest(p_modifier_ids) x) then raise exception 'Invalid duplicate modifier'; end if;
 if not exists(select 1 from public.products where id=p_product_id and tenant_id=tenant and is_available is true) then raise exception 'PRODUCT_UNAVAILABLE'; end if;
 if exists(select 1 from unnest(p_modifier_ids) chosen_id where not exists(
  select 1 from public.modifiers m join public.product_modifier_groups pg on pg.modifier_group_id=m.group_id and pg.product_id=p_product_id and pg.tenant_id=tenant
  where m.id=chosen_id and m.tenant_id=tenant and m.is_available is true)) then raise exception 'MODIFIER_UNAVAILABLE'; end if;
 for grp in select g.* from public.modifier_groups g join public.product_modifier_groups pg on pg.modifier_group_id=g.id where pg.product_id=p_product_id and pg.tenant_id=tenant loop
  select count(*) into chosen from public.modifiers where id=any(p_modifier_ids) and group_id=grp.id;
  if chosen<grp.min_selections or chosen>grp.max_selections then raise exception 'INVALID_SELECTION: %',grp.name; end if;
 end loop;
 insert into public.order_items(id,tenant_id,order_id,product_id,quantity,unit_price,notes) values(p_item_id,tenant,p_order_id,p_product_id,p_quantity,0,nullif(btrim(p_notes),''));
 insert into public.order_item_modifiers(tenant_id,order_item_id,modifier_id,name,extra_price)
 select tenant,p_item_id,id,name,extra_price from public.modifiers where id=any(p_modifier_ids) and tenant_id=tenant;
 return p_item_id;
end $f$;
revoke all on function public.add_order_item(uuid,uuid,integer,text,uuid[],uuid) from public,anon;
grant execute on function public.add_order_item(uuid,uuid,integer,text,uuid[],uuid) to authenticated;
