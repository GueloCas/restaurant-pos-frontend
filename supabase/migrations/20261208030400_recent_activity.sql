-- Fase 2: actividad reciente para ADMIN y CASHIER, leída de operation_events (solo lectura).
-- SECURITY INVOKER: rige la RLS de operation_events; el nombre del autor sale de staff_directory.
-- summary lleva los datos mínimos para armar el texto en el frontend, no las filas completas.
-- Se omiten los cambios automáticos que no dicen nada por sí solos: totales y propina del pedido,
-- mesa ocupada o libre al abrir o cerrar, y el pago marcado como devuelto (ya está la devolución).
create index operation_events_tenant_recent_idx on public.operation_events (tenant_id, created_at desc, id desc);

create function public.recent_activity(p_limit integer default 30)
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
        'table_number', t.table_number, 'product_name', pr.name,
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

revoke all on function public.recent_activity(integer) from public, anon;
grant execute on function public.recent_activity(integer) to authenticated, service_role;
