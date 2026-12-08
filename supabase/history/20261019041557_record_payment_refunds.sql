create table public.payment_refunds(
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 payment_id uuid not null unique references public.payments(id),
 amount numeric not null check(amount>0),
 reason text not null check(length(trim(reason)) between 3 and 500),
 refunded_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
alter table public.payment_refunds enable row level security;
revoke all on public.payment_refunds from anon,authenticated;
grant select,insert on public.payment_refunds to authenticated;
create policy refunds_read on public.payment_refunds for select to authenticated using(tenant_id=private.actor_tenant() and private.actor_role() in ('ADMIN','CASHIER'));
create policy refunds_insert on public.payment_refunds for insert to authenticated with check(tenant_id=private.actor_tenant() and private.actor_role()='ADMIN' and refunded_by=auth.uid());
create or replace function private.guard_payment_refund() returns trigger language plpgsql security invoker set search_path='' as $$
declare payment public.payments%rowtype; order_status text; target_order uuid;
begin
if private.actor_role() is distinct from 'ADMIN' then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select order_id into target_order from public.payments where id=new.payment_id and tenant_id=private.actor_tenant();
select status into order_status from public.orders where id=target_order and tenant_id=private.actor_tenant() for update;
select * into payment from public.payments where id=new.payment_id and tenant_id=private.actor_tenant() for update;
if not found or payment.status<>'COMPLETED' or order_status is distinct from 'CLOSED' then raise exception 'REFUND_UNAVAILABLE'; end if;
new.tenant_id:=payment.tenant_id; new.amount:=payment.amount; new.refunded_by:=auth.uid(); new.created_at:=now(); new.reason:=trim(new.reason);
return new;
end $$;
revoke all on function private.guard_payment_refund() from public,anon,authenticated;
create trigger guard_payment_refund before insert on public.payment_refunds for each row execute function private.guard_payment_refund();
create or replace function private.apply_payment_refund() returns trigger language plpgsql security invoker set search_path='' as $$
begin
update public.payments set status='REFUNDED' where id=new.payment_id and tenant_id=new.tenant_id;
return null;
end $$;
revoke all on function private.apply_payment_refund() from public,anon,authenticated;
create trigger apply_payment_refund after insert on public.payment_refunds for each row execute function private.apply_payment_refund();
create or replace function private.require_refund_record() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if new.status='REFUNDED' and old.status is distinct from new.status and not exists(
select 1 from public.payment_refunds r where r.payment_id=new.id and r.tenant_id=new.tenant_id and r.amount=new.amount
) then raise exception 'REFUND_REASON_REQUIRED'; end if;
return new;
end $$;
revoke all on function private.require_refund_record() from public,anon,authenticated;
create trigger require_refund_record before update on public.payments for each row execute function private.require_refund_record();
create trigger audit_payment_refunds after insert on public.payment_refunds for each row execute function private.audit_operation();
create or replace function public.refund_payment(p_payment_id uuid,p_reason text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare target_order uuid; result uuid; existing_reason text; order_status text;
begin
if private.actor_role() is distinct from 'ADMIN' then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
if p_reason is null or length(trim(p_reason)) not between 3 and 500 then raise exception 'INVALID_REFUND_REASON'; end if;
select order_id into target_order from public.payments where id=p_payment_id and tenant_id=private.actor_tenant();
if not found then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select status into order_status from public.orders where id=target_order and tenant_id=private.actor_tenant() for update;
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
revoke all on function public.refund_payment(uuid,text) from public,anon;
grant execute on function public.refund_payment(uuid,text) to authenticated;
