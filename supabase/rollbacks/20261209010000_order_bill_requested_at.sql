-- Antes de ejecutar: retirar el frontend que lee open_orders_board().bill_requested_at.
-- Borra las horas guardadas. Ejecutar en una sola transacción.
drop function public.open_orders_board();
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

drop trigger guard_bill_requested_at on public.orders;
drop function private.guard_bill_requested_at();

CREATE OR REPLACE FUNCTION "public"."request_order_bill"("p_order_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare parent public.orders;
begin
 if auth.uid() is null or not private.can_edit_order(p_order_id) then raise exception 'Access denied' using errcode='42501'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=private.actor_tenant() and status='OPEN' for update;
 if not found then raise exception 'ORDER_NOT_OPEN'; end if;
 if parent.subtotal<=0 then raise exception 'EMPTY_ORDER'; end if;
 if exists(select 1 from public.order_items where order_id=parent.id and status='PENDING' and cancelled_at is null) then raise exception 'UNSENT_ITEMS'; end if;
 update public.dining_tables set status='BILL_REQUESTED' where id=parent.table_id and tenant_id=parent.tenant_id;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 return parent.table_id;
end $$;

alter table public.orders drop column bill_requested_at;
