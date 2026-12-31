-- Cargo manual: algo que se cobra sin ser un producto de la carta (descorche, envase, plato fuera de carta).
-- Con destino cocina o barra sale de inmediato como comanda; sin destino queda servido, listo para cobrar.
alter table public.order_items
  alter column product_id drop not null,
  add column custom_name text,
  add column custom_destination text,
  add constraint order_items_custom_name_check check (custom_name is null or length(btrim(custom_name)) between 1 and 60),
  add constraint order_items_custom_destination_check check (custom_destination is null or (custom_name is not null and custom_destination in ('KITCHEN', 'BAR'))),
  add constraint order_items_product_or_custom_check check ((product_id is null) <> (custom_name is null));

create function private.add_custom_charge(p_order_id uuid, p_item_id uuid, p_name text, p_price integer, p_quantity integer, p_destination text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare tenant uuid := private.actor_tenant(); actor uuid := auth.uid(); parent public.orders; existing public.order_items; charge text := btrim(p_name);
begin
  -- Lo agrega quien puede editar el pedido (el mesero, solo en los suyos). La auditoría guarda quién y cuánto.
  if actor is null or tenant is null or not coalesce(private.can_edit_order(p_order_id), false) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  select * into parent from public.orders where id = p_order_id and tenant_id = tenant for update;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if p_item_id is null or charge is null or length(charge) not between 1 and 60 or p_price is null or p_price not between 1 and 10000000
    or p_quantity is null or p_quantity not between 1 and 99 or coalesce(p_destination, 'KITCHEN') not in ('KITCHEN', 'BAR') then
    raise exception 'INVALID_CHARGE';
  end if;
  -- Un reintento no cobra dos veces.
  select * into existing from public.order_items where id = p_item_id;
  if found then
    if existing.order_id <> p_order_id or existing.custom_name is distinct from charge then raise exception 'REQUEST_CONFLICT'; end if;
    return;
  end if;
  if parent.status <> 'OPEN' then raise exception 'ORDER_NOT_OPEN'; end if;

  -- El control de líneas toma el precio de la carta; aquí lo fija esta función.
  perform set_config('pos.splitting_line', 'on', true);
  insert into public.order_items (id, tenant_id, order_id, custom_name, custom_destination, quantity, unit_price, status)
  values (p_item_id, tenant, p_order_id, charge, p_destination, p_quantity, p_price, case when p_destination is null then 'SERVED' else 'SENT' end);
  perform set_config('pos.splitting_line', '', true);
  if p_destination is null then return; end if;

  insert into private.dispatch_requests (id, tenant_id, order_id, actor_id, item_ids, result)
  values (p_item_id, tenant, p_order_id, actor, array[p_item_id], jsonb_build_object('dispatch_id', p_item_id, 'item_count', 1));
  insert into public.print_jobs (tenant_id, order_id, dispatch_id, destination, status, payload)
  select tenant, p_order_id, p_item_id, p_destination, 'PENDING',
    jsonb_build_object('version', 1, 'kind', 'ORDER', 'dispatch_id', p_item_id, 'order_id', p_order_id, 'table_number', t.table_number,
      'zone', t.zone, 'sent_at', now(), 'sent_by', actor, 'items', jsonb_build_array(jsonb_build_object(
        'id', p_item_id, 'name', charge, 'quantity', p_quantity, 'unit_price', p_price, 'notes', null, 'modifiers', '[]'::jsonb)))
  from public.dining_tables t where t.id = parent.table_id and t.tenant_id = tenant;
end
$$;

revoke all on function private.add_custom_charge(uuid, uuid, text, integer, integer, text) from public, anon;
grant execute on function private.add_custom_charge(uuid, uuid, text, integer, integer, text) to authenticated;

create function public.add_custom_charge(p_order_id uuid, p_item_id uuid, p_name text, p_price integer, p_quantity integer, p_destination text)
returns void
language sql
set search_path = ''
as $$ select private.add_custom_charge(p_order_id, p_item_id, p_name, p_price, p_quantity, p_destination) $$;

revoke all on function public.add_custom_charge(uuid, uuid, text, integer, integer, text) from public, anon;
grant execute on function public.add_custom_charge(uuid, uuid, text, integer, integer, text) to authenticated, service_role;

create or replace function private.cancel_order_item_units(p_item_id uuid, p_units integer, p_expected_quantity integer, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare tenant uuid := private.actor_tenant(); item public.order_items; parent public.orders; part uuid := gen_random_uuid();
begin
  if auth.uid() is null or coalesce(private.actor_role(), '') not in ('ADMIN', 'CASHIER') then
    raise exception 'Cancellation requires supervisor' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Cancellation requires reason' using errcode = '42501'; end if;
  -- Primero el pedido y después la línea, en el mismo orden que el envío y el cobro.
  select o.* into parent from public.orders o join public.order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where i.id = p_item_id and o.tenant_id = tenant for update of o;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if parent.status <> 'OPEN' then raise exception 'ORDER_NOT_OPEN'; end if;
  select * into item from public.order_items where id = p_item_id and tenant_id = tenant for update;
  -- La cantidad esperada evita que un reintento anule dos veces.
  if item.cancelled_at is not null or item.status = 'PENDING' or item.quantity is distinct from p_expected_quantity then
    raise exception 'LINE_CHANGED';
  end if;
  if p_units is null or p_units < 1 or p_units > item.quantity then raise exception 'INVALID_UNITS'; end if;

  if p_units = item.quantity then
    update public.order_items set cancellation_reason = btrim(p_reason), cancelled_at = now(), cancelled_by = auth.uid() where id = item.id;
    return;
  end if;

  perform set_config('pos.splitting_line', 'on', true);
  update public.order_items set quantity = item.quantity - p_units where id = item.id;
  insert into public.order_items (id, tenant_id, order_id, product_id, custom_name, custom_destination, quantity, unit_price, notes, status, created_at, split_from, cancellation_reason, cancelled_at, cancelled_by)
  values (part, item.tenant_id, item.order_id, item.product_id, item.custom_name, item.custom_destination, p_units, item.unit_price, item.notes, item.status, item.created_at, coalesce(item.split_from, item.id), btrim(p_reason), now(), auth.uid());
  insert into public.order_item_modifiers (tenant_id, order_item_id, modifier_id, name, extra_price)
  select tenant_id, part, modifier_id, name, extra_price from public.order_item_modifiers where order_item_id = item.id;
  perform set_config('pos.splitting_line', '', true);
end
$$;

create or replace function private.serve_order_item_units(p_item_id uuid, p_units integer, p_expected_quantity integer)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare tenant uuid := private.actor_tenant(); item public.order_items; parent public.orders; part uuid := gen_random_uuid();
begin
  -- Sirve quien puede editar el pedido, igual que al marcar la línea completa.
  select o.* into parent from public.orders o join public.order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where i.id = p_item_id and o.tenant_id = tenant for update of o;
  if not found or auth.uid() is null or not private.can_edit_order(parent.id) then raise exception 'Access denied' using errcode = '42501'; end if;
  if parent.status <> 'OPEN' then raise exception 'ORDER_NOT_OPEN'; end if;
  select * into item from public.order_items where id = p_item_id and tenant_id = tenant for update;
  if item.cancelled_at is not null or item.status <> 'SENT' or item.quantity is distinct from p_expected_quantity then
    raise exception 'LINE_CHANGED';
  end if;
  if p_units is null or p_units < 1 or p_units > item.quantity then raise exception 'INVALID_UNITS'; end if;

  if p_units = item.quantity then
    update public.order_items set status = 'SERVED' where id = item.id;
    return;
  end if;

  perform set_config('pos.splitting_line', 'on', true);
  update public.order_items set quantity = item.quantity - p_units where id = item.id;
  insert into public.order_items (id, tenant_id, order_id, product_id, custom_name, custom_destination, quantity, unit_price, notes, status, created_at, split_from)
  values (part, item.tenant_id, item.order_id, item.product_id, item.custom_name, item.custom_destination, p_units, item.unit_price, item.notes, 'SERVED', item.created_at, coalesce(item.split_from, item.id));
  insert into public.order_item_modifiers (tenant_id, order_item_id, modifier_id, name, extra_price)
  select tenant_id, part, modifier_id, name, extra_price from public.order_item_modifiers where order_item_id = item.id;
  perform set_config('pos.splitting_line', '', true);
end
$$;

-- La cuenta, el detalle de venta y la actividad muestran el nombre del cargo.
CREATE OR REPLACE FUNCTION "public"."order_print_data"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare result jsonb;
begin
if auth.uid() is null or private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER','WAITER') then raise exception 'PRINT_FORBIDDEN' using errcode='42501'; end if;
select jsonb_build_object('id',o.id,'status',o.status,'created_at',o.created_at,'subtotal',o.subtotal,'tip',o.tip_amount,'total',o.total_amount,
'table_number',t.table_number,'zone',t.zone,
'items',coalesce((select jsonb_agg(jsonb_build_object(
'id',i.id,'name',coalesce(sent.item->>'name',p.name,i.custom_name,'Producto'),
'destination',coalesce(sent.destination,c.print_destination,i.custom_destination),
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

CREATE OR REPLACE FUNCTION "public"."sale_order_detail"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare result jsonb;
begin
if private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SALES_FORBIDDEN' using errcode='42501'; end if;
select jsonb_build_object('id',o.id,'status',o.status,'subtotal',o.subtotal,'tip',o.tip_amount,'total',o.total_amount,
'items',coalesce((select jsonb_agg(jsonb_build_object(
 'id',i.id,'name',coalesce(p.name,i.custom_name,'Producto'),'quantity',i.quantity,'unit_price',i.unit_price,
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

create or replace function public.recent_activity(p_limit integer default 30)
returns table (
  id uuid,
  created_at timestamptz,
  actor_id uuid,
  actor_name text,
  entity text,
  operation text,
  entity_id uuid,
  summary jsonb
)
language plpgsql stable
set search_path = ''
as $$
begin
  if private.actor_role() is null or private.actor_role() not in ('ADMIN', 'CASHIER') then
    raise exception 'ACTIVITY_FORBIDDEN' using errcode = '42501';
  end if;
  return query
  with events as (
    select e.id, e.created_at, e.actor_id, e.entity, e.operation, e.entity_id, e.tenant_id,
      e.before_data as old, coalesce(e.after_data, e.before_data) as new
    from public.operation_events e
    where e.tenant_id = private.actor_tenant()
      and (
        e.operation <> 'UPDATE'
        or (e.entity = 'orders' and (
          e.before_data ->> 'status' is distinct from e.after_data ->> 'status'
          or e.before_data ->> 'table_id' is distinct from e.after_data ->> 'table_id'
          or e.before_data ->> 'waiter_id' is distinct from e.after_data ->> 'waiter_id'))
        or (e.entity = 'order_items' and (
          e.before_data ->> 'status' is distinct from e.after_data ->> 'status'
          or e.before_data ->> 'quantity' is distinct from e.after_data ->> 'quantity'
          or e.before_data ->> 'cancelled_at' is distinct from e.after_data ->> 'cancelled_at'))
        or (e.entity = 'dining_tables' and (
          e.before_data ->> 'table_number' is distinct from e.after_data ->> 'table_number'
          or e.before_data ->> 'zone' is distinct from e.after_data ->> 'zone'
          or (e.after_data ->> 'status' = 'BILL_REQUESTED' and e.before_data ->> 'status' is distinct from 'BILL_REQUESTED')))
        or e.entity = 'cash_shifts'
      )
    order by e.created_at desc, e.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100)
  )
  select e.id, e.created_at, e.actor_id, s.full_name, e.entity, e.operation, e.entity_id,
    jsonb_strip_nulls(case e.entity
      when 'orders' then jsonb_build_object(
        'table_number', t.table_number, 'status', e.new ->> 'status', 'previous_status', e.old ->> 'status',
        'total', e.new -> 'total_amount', 'reason', e.new ->> 'cancellation_reason')
      when 'order_items' then jsonb_build_object(
        'table_number', t.table_number, 'product_name', coalesce(pr.name, e.new ->> 'custom_name'),
        'custom', e.new ->> 'custom_name' is not null and e.new ->> 'split_from' is null,
        'quantity', e.new -> 'quantity', 'previous_quantity', e.old -> 'quantity',
        'status', e.new ->> 'status', 'previous_status', e.old ->> 'status',
        'cancelled', e.new ->> 'cancelled_at' is not null, 'reason', e.new ->> 'cancellation_reason')
      when 'payments' then jsonb_build_object(
        'table_number', t.table_number, 'amount', e.new -> 'amount', 'method', e.new ->> 'payment_method')
      when 'payment_refunds' then jsonb_build_object(
        'table_number', t.table_number, 'amount', e.new -> 'amount', 'method', pay.payment_method, 'reason', e.new ->> 'reason')
      when 'cash_shifts' then jsonb_build_object(
        'status', e.new ->> 'status', 'opening_cash', e.new -> 'opening_cash',
        'counted_cash', e.new -> 'counted_cash', 'difference', e.new -> 'difference')
      when 'cash_movements' then jsonb_build_object(
        'kind', e.new ->> 'kind', 'amount', e.new -> 'amount', 'reason', e.new ->> 'reason')
      when 'dining_tables' then jsonb_build_object(
        'table_number', e.new ->> 'table_number', 'zone', e.new ->> 'zone', 'status', e.new ->> 'status',
        'previous_number', e.old ->> 'table_number', 'previous_zone', e.old ->> 'zone')
      else '{}'::jsonb
    end)
  from events e
  left join public.staff_directory() s on s.id = e.actor_id
  left join public.payments pay on e.entity = 'payment_refunds' and pay.id = (e.new ->> 'payment_id')::uuid and pay.tenant_id = e.tenant_id
  left join public.orders o on o.tenant_id = e.tenant_id and o.id = case e.entity
    when 'orders' then e.entity_id
    when 'order_items' then (e.new ->> 'order_id')::uuid
    when 'payments' then (e.new ->> 'order_id')::uuid
    when 'payment_refunds' then pay.order_id
  end
  left join public.dining_tables t on t.id = o.table_id and t.tenant_id = e.tenant_id
  left join public.products pr on e.entity = 'order_items' and pr.id = (e.new ->> 'product_id')::uuid and pr.tenant_id = e.tenant_id
  order by e.created_at desc, e.id desc;
end $$;
