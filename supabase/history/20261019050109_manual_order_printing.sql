create function public.order_print_data(p_order_id uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
if auth.uid() is null or private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER','WAITER') then raise exception 'PRINT_FORBIDDEN' using errcode='42501'; end if;
select jsonb_build_object('id',o.id,'status',o.status,'created_at',o.created_at,'subtotal',o.subtotal,'tip',o.tip_amount,'total',o.total_amount,
'table_number',t.table_number,'zone',t.zone,
'items',coalesce((select jsonb_agg(jsonb_build_object(
'id',i.id,'name',coalesce(sent.item->>'name',p.name,'Producto'),
'destination',coalesce(sent.destination,c.print_destination),
'quantity',i.quantity,'unit_price',i.unit_price,'notes',i.notes,'status',i.status,
'extras',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'extra_price',x.extra_price) order by x.id) from public.order_item_modifiers x where x.order_item_id=i.id and x.tenant_id=o.tenant_id),'[]'::jsonb)
) order by i.created_at,i.id)
from public.order_items i
left join public.products p on p.id=i.product_id and p.tenant_id=i.tenant_id
left join public.categories c on c.id=p.category_id and c.tenant_id=p.tenant_id
left join lateral (
select j.destination,entry.item from public.print_jobs j cross join lateral jsonb_array_elements(j.payload->'items') as entry(item)
where j.tenant_id=o.tenant_id and j.order_id=o.id and j.dispatch_id is not null and j.destination in ('KITCHEN','BAR') and entry.item->>'id'=i.id::text
order by j.created_at desc,j.id desc limit 1
) sent on i.status<>'PENDING'
where i.order_id=o.id and i.tenant_id=o.tenant_id and i.cancelled_at is null),'[]'::jsonb))
into result from public.orders o join public.dining_tables t on t.id=o.table_id and t.tenant_id=o.tenant_id
where o.id=p_order_id and o.tenant_id=private.actor_tenant();
if result is null then raise exception 'PRINT_FORBIDDEN' using errcode='42501'; end if;
return result;
end $$;
revoke all on function public.order_print_data(uuid) from public,anon;
grant execute on function public.order_print_data(uuid) to authenticated;
