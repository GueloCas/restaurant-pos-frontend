-- Fase 2: una fila por pedido abierto, para Mis mesas, Salón y Cola de cobros.
-- SECURITY INVOKER: rigen las RLS de orders, order_items y dining_tables. El nombre del mesero sale de
-- staff_directory. Los conteos son de líneas no anuladas (igual que item_count en send_order_items).
create function public.open_orders_board()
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
  bill_requested boolean
)
language sql stable
set search_path = ''
as $$
  select o.id, t.id, t.table_number, t.zone, t.status, o.waiter_id, s.full_name, o.created_at,
    o.subtotal, o.total_amount, i.pending, i.sent, i.served, i.oldest_pending_at,
    t.status = 'BILL_REQUESTED'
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
  order by (t.status = 'BILL_REQUESTED') desc, o.created_at, o.id
$$;

revoke all on function public.open_orders_board() from public, anon;
grant execute on function public.open_orders_board() to authenticated, service_role;
