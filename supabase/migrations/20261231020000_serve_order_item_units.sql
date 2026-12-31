-- Servir de a una unidad y contar unidades (no filas) en el tablero.
-- Las líneas que salen de dividir otra recuerdan cuál (split_from): así la comanda sabe cuánto queda de lo enviado.
alter table public.order_items add column split_from uuid;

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
  insert into public.order_items (id, tenant_id, order_id, product_id, quantity, unit_price, notes, status, created_at, split_from, cancellation_reason, cancelled_at, cancelled_by)
  values (part, item.tenant_id, item.order_id, item.product_id, p_units, item.unit_price, item.notes, item.status, item.created_at, coalesce(item.split_from, item.id), btrim(p_reason), now(), auth.uid());
  insert into public.order_item_modifiers (tenant_id, order_item_id, modifier_id, name, extra_price)
  select tenant_id, part, modifier_id, name, extra_price from public.order_item_modifiers where order_item_id = item.id;
  perform set_config('pos.splitting_line', '', true);
end
$$;

create function private.serve_order_item_units(p_item_id uuid, p_units integer, p_expected_quantity integer)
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
  insert into public.order_items (id, tenant_id, order_id, product_id, quantity, unit_price, notes, status, created_at, split_from)
  values (part, item.tenant_id, item.order_id, item.product_id, p_units, item.unit_price, item.notes, 'SERVED', item.created_at, coalesce(item.split_from, item.id));
  insert into public.order_item_modifiers (tenant_id, order_item_id, modifier_id, name, extra_price)
  select tenant_id, part, modifier_id, name, extra_price from public.order_item_modifiers where order_item_id = item.id;
  perform set_config('pos.splitting_line', '', true);
end
$$;

revoke all on function private.serve_order_item_units(uuid, integer, integer) from public, anon;
grant execute on function private.serve_order_item_units(uuid, integer, integer) to authenticated;

create function public.serve_order_item_units(p_item_id uuid, p_units integer, p_expected_quantity integer)
returns void
language sql
set search_path = ''
as $$ select private.serve_order_item_units(p_item_id, p_units, p_expected_quantity) $$;

revoke all on function public.serve_order_item_units(uuid, integer, integer) from public, anon;
grant execute on function public.serve_order_item_units(uuid, integer, integer) to authenticated, service_role;

-- items_pending, items_sent e items_served pasan a ser unidades. Así dividir una línea no parece un envío nuevo.
create or replace function public.open_orders_board()
returns table (
  order_id uuid,
  table_id uuid,
  table_number text,
  zone text,
  table_status text,
  waiter_id uuid,
  waiter_name text,
  created_at timestamptz,
  subtotal numeric,
  total_amount numeric,
  items_pending integer,
  items_sent integer,
  items_served integer,
  oldest_pending_at timestamptz,
  bill_requested boolean,
  bill_requested_at timestamptz
)
language sql stable
set search_path = ''
as $$
  select o.id, t.id, t.table_number, t.zone, t.status, o.waiter_id, s.full_name, o.created_at,
    o.subtotal, o.total_amount, i.pending, i.sent, i.served, i.oldest_pending_at,
    t.status = 'BILL_REQUESTED',
    case when t.status = 'BILL_REQUESTED' then o.bill_requested_at end
  from public.orders o
  join public.dining_tables t on t.id = o.table_id and t.tenant_id = o.tenant_id
  left join public.staff_directory() s on s.id = o.waiter_id
  cross join lateral (
    select coalesce(sum(l.quantity) filter (where l.status = 'PENDING'), 0)::integer as pending,
      coalesce(sum(l.quantity) filter (where l.status = 'SENT'), 0)::integer as sent,
      coalesce(sum(l.quantity) filter (where l.status = 'SERVED'), 0)::integer as served,
      min(l.created_at) filter (where l.status = 'PENDING') as oldest_pending_at
    from public.order_items l
    where l.order_id = o.id and l.tenant_id = o.tenant_id and l.cancelled_at is null
  ) i
  where o.tenant_id = (select private.actor_tenant()) and o.status = 'OPEN'
  order by (t.status = 'BILL_REQUESTED') desc,
    case when t.status = 'BILL_REQUESTED' then coalesce(o.bill_requested_at, o.created_at) else o.created_at end,
    o.id
$$;
