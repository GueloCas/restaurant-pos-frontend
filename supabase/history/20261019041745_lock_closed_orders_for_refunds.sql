create or replace function private.lock_refund_payment(p_payment_id uuid) returns text
language plpgsql security definer set search_path='' as $$
declare target_order uuid; result text;
begin
if auth.uid() is null or private.actor_role() is distinct from 'ADMIN' then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select order_id into target_order from public.payments where id=p_payment_id and tenant_id=private.actor_tenant();
if not found then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select status into result from public.orders where id=target_order and tenant_id=private.actor_tenant() for update;
perform 1 from public.payments where id=p_payment_id and tenant_id=private.actor_tenant() for update;
return result;
end $$;
revoke all on function private.lock_refund_payment(uuid) from public,anon;
grant execute on function private.lock_refund_payment(uuid) to authenticated;
create or replace function private.guard_payment_refund() returns trigger language plpgsql security invoker set search_path='' as $$
declare payment public.payments%rowtype; order_status text; target_order uuid;
begin
if private.actor_role() is distinct from 'ADMIN' then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select order_id into target_order from public.payments where id=new.payment_id and tenant_id=private.actor_tenant();
order_status:=private.lock_refund_payment(new.payment_id);
select * into payment from public.payments where id=new.payment_id and tenant_id=private.actor_tenant() for update;
if not found or payment.status<>'COMPLETED' or order_status is distinct from 'CLOSED' then raise exception 'REFUND_UNAVAILABLE'; end if;
new.tenant_id:=payment.tenant_id; new.amount:=payment.amount; new.refunded_by:=auth.uid(); new.created_at:=now(); new.reason:=trim(new.reason);
return new;
end $$;
create or replace function public.refund_payment(p_payment_id uuid,p_reason text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare target_order uuid; result uuid; existing_reason text; order_status text;
begin
if private.actor_role() is distinct from 'ADMIN' then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
if p_reason is null or length(trim(p_reason)) not between 3 and 500 then raise exception 'INVALID_REFUND_REASON'; end if;
select order_id into target_order from public.payments where id=p_payment_id and tenant_id=private.actor_tenant();
if not found then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
order_status:=private.lock_refund_payment(p_payment_id);
perform 1 from public.payments where id=p_payment_id and tenant_id=private.actor_tenant() for update;
select id,reason into result,existing_reason from public.payment_refunds where payment_id=p_payment_id and tenant_id=private.actor_tenant();
if found then
 if existing_reason=trim(p_reason) then return result; end if;
 raise exception 'PAYMENT_ALREADY_REFUNDED';
end if;
if order_status is distinct from 'CLOSED' then raise exception 'REFUND_UNAVAILABLE'; end if;
insert into public.payment_refunds(tenant_id,payment_id,amount,reason,refunded_by)
values(private.actor_tenant(),p_payment_id,1,trim(p_reason),auth.uid()) returning id into result;
return result;
end $$;

