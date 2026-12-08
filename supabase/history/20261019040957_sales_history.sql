create or replace function public.sales_history(p_from date,p_to date,p_page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
if private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SALES_FORBIDDEN' using errcode='42501'; end if;
if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_page is null or p_page<0 or p_page>100000 then raise exception 'INVALID_SALES_RANGE'; end if;
with filtered as materialized (
 select p.id,p.order_id,p.amount,p.payment_method,p.status,p.created_at,p.tip_at_payment,
 t.table_number,t.zone,o.status as order_status
 from public.payments p join public.orders o on o.id=p.order_id and o.tenant_id=p.tenant_id
 left join public.dining_tables t on t.id=o.table_id and t.tenant_id=o.tenant_id
 where p.tenant_id=private.actor_tenant()
 and p.created_at >= (p_from::timestamp at time zone 'America/Santiago')
 and p.created_at < ((p_to+1)::timestamp at time zone 'America/Santiago')
), page as (select * from filtered order by created_at desc,id desc limit 20 offset p_page*20)
select jsonb_build_object(
 'count',(select count(*) from filtered),
 'collected',coalesce((select sum(amount) from filtered where status='COMPLETED'),0),
 'tips',coalesce((select sum(tip_at_payment) from filtered where status='COMPLETED'),0),
 'refunded',coalesce((select sum(amount) from filtered where status='REFUNDED'),0),
 'rows',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'::jsonb)
) into result;
return result;
end $$;
revoke all on function public.sales_history(date,date,integer) from public,anon;
grant execute on function public.sales_history(date,date,integer) to authenticated;

create or replace function public.sale_order_detail(p_order_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
if private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SALES_FORBIDDEN' using errcode='42501'; end if;
select jsonb_build_object('id',o.id,'status',o.status,'subtotal',o.subtotal,'tip',o.tip_amount,'total',o.total_amount,
'items',coalesce((select jsonb_agg(jsonb_build_object(
 'id',i.id,'name',coalesce(p.name,'Producto'),'quantity',i.quantity,'unit_price',i.unit_price,
 'notes',i.notes,'cancelled_at',i.cancelled_at,
 'extras',coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'extra_price',m.extra_price) order by m.id)
 from public.order_item_modifiers m where m.order_item_id=i.id and m.tenant_id=o.tenant_id),'[]'::jsonb)
) order by i.created_at,i.id) from public.order_items i left join public.products p on p.id=i.product_id and p.tenant_id=i.tenant_id where i.order_id=o.id and i.tenant_id=o.tenant_id),'[]'::jsonb),
'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount,'method',p.payment_method,'status',p.status,'created_at',p.created_at,'cash_received',p.cash_received,'change',p.change_amount) order by p.created_at,p.id) from public.payments p where p.order_id=o.id and p.tenant_id=o.tenant_id),'[]'::jsonb))
into result from public.orders o where o.id=p_order_id and o.tenant_id=private.actor_tenant()
and exists(select 1 from public.payments p where p.order_id=o.id and p.tenant_id=o.tenant_id);
if result is null then raise exception 'SALE_NOT_FOUND' using errcode='42501'; end if;
return result;
end $$;
revoke all on function public.sale_order_detail(uuid) from public,anon;
grant execute on function public.sale_order_detail(uuid) to authenticated;
