-- Fase 2: resumen del día para Administración. Solo ADMIN.
-- SECURITY INVOKER: el administrador ya puede leer por RLS todo lo que usa.
-- p_day (hora de Chile) acota sales, by_hour y top_products. floor, shift y alerts describen el momento
-- actual; CANCELLATIONS_TODAY cuenta las anulaciones de hoy.
create function public.admin_day_summary(p_day date default ((now() at time zone 'America/Santiago')::date))
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  tenant uuid := private.actor_tenant();
  today date := (now() at time zone 'America/Santiago')::date;
  day date;
  day_start timestamptz;
  day_end timestamptz;
  stale_hours integer;
  history jsonb;
  completed bigint;
  result jsonb;
begin
  if private.actor_role() is distinct from 'ADMIN' then
    raise exception 'SUMMARY_FORBIDDEN' using errcode = '42501';
  end if;
  day := coalesce(p_day, today);
  day_start := day::timestamp at time zone 'America/Santiago';
  day_end := (day + 1)::timestamp at time zone 'America/Santiago';

  select coalesce((t.settings ->> 'stale_order_hours')::numeric::integer, 4) into stale_hours
  from public.tenants t where t.id = tenant;

  -- Los totales salen de sales_history para que Resumen y Ventas no puedan diferir.
  history := public.sales_history(day, day, 0);
  select count(*) into completed
  from public.payments p
  where p.tenant_id = tenant and p.status = 'COMPLETED' and p.created_at >= day_start and p.created_at < day_end;

  with open_orders as (
    select o.id, o.table_id, o.created_at, t.table_number,
      exists (select 1 from public.order_items i where i.order_id = o.id and i.tenant_id = o.tenant_id and i.cancelled_at is null) as has_items
    from public.orders o
    join public.dining_tables t on t.id = o.table_id and t.tenant_id = o.tenant_id
    where o.tenant_id = tenant and o.status = 'OPEN'
  ),
  alerts (type, severity, message_key, entity_id, params, since) as (
    select 'TABLE_MISMATCH', 'critical',
      case when t.status = 'AVAILABLE' then 'order_on_free_table' else 'table_without_order' end,
      t.id, jsonb_build_object('table_id', t.id, 'table_number', t.table_number), null::timestamptz
    from public.dining_tables t
    where t.tenant_id = tenant
      and (t.status = 'AVAILABLE') = exists (select 1 from open_orders o where o.table_id = t.id)
    union all
    select 'STALE_ORDER', 'warning', 'stale_order', o.id,
      jsonb_build_object('table_id', o.table_id, 'table_number', o.table_number, 'since', o.created_at, 'hours', stale_hours), o.created_at
    from open_orders o
    where o.created_at < now() - make_interval(hours => stale_hours)
    union all
    select 'EMPTY_ORDER', 'warning', 'empty_order', o.id,
      jsonb_build_object('table_id', o.table_id, 'table_number', o.table_number, 'since', o.created_at), o.created_at
    from open_orders o
    where not o.has_items and o.created_at < now() - interval '30 minutes'
    union all
    select 'SHIFT_DIFFERENCE', 'warning',
      case when s.difference < 0 then 'shift_shortage' else 'shift_surplus' end,
      s.id, jsonb_build_object('difference', s.difference, 'closed_at', s.closed_at), s.closed_at
    from (
      select c.id, c.difference, c.closed_at from public.cash_shifts c
      where c.tenant_id = tenant and c.status = 'CLOSED'
      order by c.closed_at desc, c.id desc limit 1
    ) s
    where s.difference <> 0
    union all
    select 'UNAVAILABLE_PRODUCTS', 'info', 'unavailable_products', null::uuid,
      jsonb_build_object('count', count(*)), null::timestamptz
    from public.products p
    where p.tenant_id = tenant and p.is_available is not true
    having count(*) > 0
    union all
    select 'CANCELLATIONS_TODAY', 'info', 'cancellations_today', null::uuid,
      jsonb_build_object('count', count(*)), null::timestamptz
    from public.orders o
    where o.tenant_id = tenant and o.status = 'CANCELLED'
      and o.cancelled_at >= (today::timestamp at time zone 'America/Santiago')
      and o.cancelled_at < ((today + 1)::timestamp at time zone 'America/Santiago')
    having count(*) > 0
  ),
  -- Un pedido cuenta como vendido el día de su último cobro vigente, y solo si quedó cerrado.
  sold_orders as (
    select o.id from public.orders o
    join public.payments p on p.order_id = o.id and p.tenant_id = o.tenant_id and p.status = 'COMPLETED'
    where o.tenant_id = tenant and o.status = 'CLOSED'
    group by o.id
    having max(p.created_at) >= day_start and max(p.created_at) < day_end
  ),
  top_products as (
    select i.product_id, pr.name,
      sum(i.quantity) as quantity,
      sum(i.quantity * (i.unit_price + coalesce((
        select sum(m.extra_price) from public.order_item_modifiers m where m.order_item_id = i.id and m.tenant_id = i.tenant_id
      ), 0))) as amount
    from sold_orders s
    join public.order_items i on i.order_id = s.id and i.tenant_id = tenant and i.cancelled_at is null
    join public.products pr on pr.id = i.product_id and pr.tenant_id = i.tenant_id
    group by i.product_id, pr.name
    order by quantity desc, amount desc, pr.name
    limit 5
  ),
  by_hour as (
    select extract(hour from p.created_at at time zone 'America/Santiago')::integer as hour,
      sum(p.amount) as amount, count(*) as count
    from public.payments p
    where p.tenant_id = tenant and p.status = 'COMPLETED' and p.created_at >= day_start and p.created_at < day_end
    group by 1
  )
  select jsonb_build_object(
    'day', day,
    'sales', jsonb_build_object(
      'collected', history -> 'collected',
      'count', history -> 'count',
      'completed_count', completed,
      'average_ticket', case when completed > 0 then round((history ->> 'collected')::numeric / completed) end,
      'tips', history -> 'tips',
      'refunded', history -> 'refunded'
    ),
    'floor', (
      select jsonb_build_object(
        'tables', count(*),
        'occupied', count(*) filter (where t.status <> 'AVAILABLE'),
        'bill_requested', count(*) filter (where t.status = 'BILL_REQUESTED'),
        'open_orders', (select count(*) from open_orders)
      )
      from public.dining_tables t where t.tenant_id = tenant
    ),
    'shift', (
      select jsonb_build_object(
        'id', c.id,
        'opened_by_name', c.opened_by_name,
        'opened_at', c.created_at,
        'opening_cash', c.opening_cash,
        'expected_cash', private.cash_shift_totals(c.id) -> 'expected_cash'
      )
      from public.cash_shifts c where c.tenant_id = tenant and c.status = 'OPEN'
    ),
    'by_hour', coalesce((select jsonb_agg(to_jsonb(h) order by h.hour) from by_hour h), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(to_jsonb(p) order by p.quantity desc, p.amount desc, p.name) from top_products p), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(
        jsonb_build_object('type', a.type, 'severity', a.severity, 'message_key', a.message_key, 'entity_id', a.entity_id, 'params', a.params)
        order by array_position(array['critical', 'warning', 'info'], a.severity), a.since, a.type, a.entity_id
      )
      from alerts a
    ), '[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.admin_day_summary(date) from public, anon;
grant execute on function public.admin_day_summary(date) to authenticated, service_role;
