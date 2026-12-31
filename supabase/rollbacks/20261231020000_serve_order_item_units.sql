-- Antes de volver atrás hay que reaplicar cancel_order_item_units de 20261231010000 (usa split_from mientras exista esta migración).
drop function public.serve_order_item_units(uuid, integer, integer);
drop function private.serve_order_item_units(uuid, integer, integer);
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
    select (count(*) filter (where l.status = 'PENDING'))::integer as pending,
      (count(*) filter (where l.status = 'SENT'))::integer as sent,
      (count(*) filter (where l.status = 'SERVED'))::integer as served,
      min(l.created_at) filter (where l.status = 'PENDING') as oldest_pending_at
    from public.order_items l
    where l.order_id = o.id and l.tenant_id = o.tenant_id and l.cancelled_at is null
  ) i
  where o.tenant_id = (select private.actor_tenant()) and o.status = 'OPEN'
  order by (t.status = 'BILL_REQUESTED') desc,
    case when t.status = 'BILL_REQUESTED' then coalesce(o.bill_requested_at, o.created_at) else o.created_at end,
    o.id
$$;
