-- Fase 4: hora real en que se pidió la cuenta (orders.bill_requested_at).
-- La fija request_order_bill y open_orders_board la devuelve; la Cola de cobros ordena y mide la espera con ella.
alter table public.orders add column bill_requested_at timestamptz;

-- Pedidos que ya tenían la cuenta pedida: la hora sale de la auditoría (último paso de su mesa a BILL_REQUESTED
-- desde que se abrió el pedido). Sin ese registro queda en null y el tablero usa la apertura del pedido.
-- Va antes del trigger de abajo para no depender de él.
update public.orders o set bill_requested_at = requested.at
from (
  select pending.id, max(e.created_at) as at
  from public.orders pending
  join public.dining_tables t on t.id = pending.table_id and t.tenant_id = pending.tenant_id and t.status = 'BILL_REQUESTED'
  join public.operation_events e on e.tenant_id = pending.tenant_id and e.entity = 'dining_tables' and e.entity_id = t.id
    and e.after_data ->> 'status' = 'BILL_REQUESTED' and e.before_data ->> 'status' is distinct from 'BILL_REQUESTED'
    and e.created_at >= pending.created_at
  where pending.status = 'OPEN'
  group by pending.id
) requested
where o.id = requested.id;

-- La hora la pone la base: un cliente no puede elegirla, borrarla ni mover la de una cuenta ya pedida.
create function private.guard_bill_requested_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Sin usuario (migraciones y mantenimiento) no se restringe.
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if new.bill_requested_at is not null then
      raise exception 'Bill request time is server managed' using errcode = '42501';
    end if;
  elsif new.bill_requested_at is distinct from old.bill_requested_at then
    if new.bill_requested_at is null or (old.bill_requested_at is not null and exists (
      select 1 from public.dining_tables t where t.id = old.table_id and t.status = 'BILL_REQUESTED')) then
      raise exception 'Bill request time is server managed' using errcode = '42501';
    end if;
    new.bill_requested_at := now();
  end if;
  return new;
end $$;
revoke all on function private.guard_bill_requested_at() from public;

create trigger guard_bill_requested_at before insert or update on public.orders
  for each row execute function private.guard_bill_requested_at();

-- Pedir la cuenta otra vez conserva la hora; si la mesa había vuelto a "ocupada", la renueva.
create or replace function public.request_order_bill(p_order_id uuid) returns uuid
language plpgsql
set search_path = ''
as $$
declare parent public.orders;
begin
 if auth.uid() is null or not private.can_edit_order(p_order_id) then raise exception 'Access denied' using errcode='42501'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=private.actor_tenant() and status='OPEN' for update;
 if not found then raise exception 'ORDER_NOT_OPEN'; end if;
 if parent.subtotal<=0 then raise exception 'EMPTY_ORDER'; end if;
 if exists(select 1 from public.order_items where order_id=parent.id and status='PENDING' and cancelled_at is null) then raise exception 'UNSENT_ITEMS'; end if;
 update public.orders o set bill_requested_at=now() where o.id=parent.id and (o.bill_requested_at is null
   or not exists(select 1 from public.dining_tables t where t.id=o.table_id and t.status='BILL_REQUESTED'));
 update public.dining_tables set status='BILL_REQUESTED' where id=parent.table_id and tenant_id=parent.tenant_id;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 return parent.table_id;
end $$;

-- Cambia el tipo de retorno, así que se recrea. La columna nueva va al final.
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

revoke all on function public.open_orders_board() from public, anon;
grant execute on function public.open_orders_board() to authenticated, service_role;
