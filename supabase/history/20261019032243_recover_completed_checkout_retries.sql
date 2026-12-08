create or replace function public.settle_order(p_order_id uuid,p_payment_id uuid,p_method text,p_tip numeric,p_cash_received numeric,p_expected_subtotal numeric,p_expected_paid numeric)
returns jsonb language plpgsql security invoker set search_path='' as $f$
declare parent public.orders; existing public.payments; payment public.payments; paid numeric; balance numeric;
begin
 if auth.uid() is null or private.actor_tenant() is null or coalesce(private.actor_role(),'') not in ('ADMIN','CASHIER') then raise exception 'Access denied' using errcode='42501'; end if;
 if p_payment_id is null or p_method is null or p_method not in ('CASH','DEBIT','CREDIT','TRANSFER') or p_tip is null or p_tip<0 or p_tip<>trunc(p_tip) or p_tip>1000000000000 or p_tip::text in ('NaN','Infinity','-Infinity') then raise exception 'INVALID_PAYMENT'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=private.actor_tenant();
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 select * into existing from public.payments where id=p_payment_id;
 if found then
  if existing.order_id<>p_order_id or existing.tenant_id<>parent.tenant_id or existing.payment_method<>p_method or existing.tip_at_payment is distinct from p_tip or existing.cash_received is distinct from p_cash_received or existing.status<>'COMPLETED' or parent.status<>'CLOSED' then raise exception 'REQUEST_CONFLICT'; end if;
  return jsonb_build_object('payment_id',existing.id,'amount',existing.amount,'change',coalesce(existing.change_amount,0),'order_id',parent.id,'status',parent.status);
 end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=private.actor_tenant() and status='OPEN' for update;
 if not found then
  if exists(select 1 from public.payments where id=p_payment_id) then return public.settle_order(p_order_id,p_payment_id,p_method,p_tip,p_cash_received,p_expected_subtotal,p_expected_paid); end if;
  raise exception 'ORDER_NOT_OPEN';
 end if;
 select coalesce(sum(amount),0) into paid from public.payments where order_id=parent.id and tenant_id=parent.tenant_id and status='COMPLETED';
 if p_expected_subtotal is distinct from parent.subtotal or p_expected_paid is distinct from paid then raise exception 'ORDER_CHANGED'; end if;
 if parent.subtotal<=0 then raise exception 'EMPTY_ORDER'; end if;
 if exists(select 1 from public.order_items where order_id=parent.id and status='PENDING' and cancelled_at is null) then raise exception 'UNSENT_ITEMS'; end if;
 balance:=parent.subtotal+p_tip-paid;
 if balance<=0 or balance<>trunc(balance) then raise exception 'INVALID_BALANCE'; end if;
 if p_method='CASH' then
  if p_cash_received is null or p_cash_received<balance or p_cash_received<>trunc(p_cash_received) or p_cash_received>1000000000000 or p_cash_received::text in ('NaN','Infinity','-Infinity') then raise exception 'INSUFFICIENT_CASH'; end if;
 elsif p_cash_received is not null then raise exception 'INVALID_PAYMENT'; end if;
 update public.orders set tip_amount=p_tip where id=parent.id;
 insert into public.payments(id,tenant_id,order_id,amount,payment_method,cash_received)
 values(p_payment_id,parent.tenant_id,parent.id,balance,p_method,p_cash_received) returning * into payment;
 update public.orders set status='CLOSED' where id=parent.id;
 return jsonb_build_object('payment_id',payment.id,'amount',payment.amount,'change',coalesce(payment.change_amount,0),'order_id',parent.id,'status','CLOSED');
end $f$;
revoke all on function public.settle_order(uuid,uuid,text,numeric,numeric,numeric,numeric) from public,anon;
grant execute on function public.settle_order(uuid,uuid,text,numeric,numeric,numeric,numeric) to authenticated;
