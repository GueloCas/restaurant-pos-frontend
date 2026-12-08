create table public.cash_movements(
 id uuid primary key,
 tenant_id uuid not null references public.tenants(id),
 cash_shift_id uuid not null,
 kind text not null check(kind in ('IN','OUT')),
 amount numeric not null check(amount>0 and amount<=1000000000000 and amount=trunc(amount)),
 reason text not null check(length(trim(reason)) between 3 and 500),
 recorded_by uuid not null references public.profiles(id),
 recorded_by_name text not null,
 created_at timestamptz not null default now(),
 foreign key(tenant_id,cash_shift_id) references public.cash_shifts(tenant_id,id)
);
create index cash_movements_shift_idx on public.cash_movements(tenant_id,cash_shift_id,created_at desc,id desc);
alter table public.cash_movements enable row level security;
revoke all on public.cash_movements from anon,authenticated;
grant select on public.cash_movements to authenticated;
create policy movements_read on public.cash_movements for select to authenticated using(tenant_id=private.actor_tenant() and private.actor_role() in ('ADMIN','CASHIER'));
create trigger audit_cash_movements after insert on public.cash_movements for each row execute function private.audit_operation();

create or replace function private.cash_shift_totals(p_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
with amounts as (
 select payment_method as method,sum(amount) as collected,sum(coalesce(tip_at_payment,0)) as tips,count(*) as payments
 from public.payments where tenant_id=private.actor_tenant() and cash_shift_id=p_id group by payment_method
), refunds as (
 select p.payment_method as method,sum(r.amount) as refunded,sum(coalesce(p.tip_at_payment,0)) as refunded_tips
 from public.payment_refunds r join public.payments p on p.id=r.payment_id and p.tenant_id=r.tenant_id
 where r.tenant_id=private.actor_tenant() and r.cash_shift_id=p_id group by p.payment_method
), methods as (
 select m.method,coalesce(a.collected,0) as collected,coalesce(a.tips,0) as tips,coalesce(a.payments,0) as payments,
 coalesce(r.refunded,0) as refunded,coalesce(r.refunded_tips,0) as refunded_tips
 from unnest(array['CASH','DEBIT','CREDIT','TRANSFER']) as m(method)
 left join amounts a on a.method=m.method left join refunds r on r.method=m.method
), movements as (
 select coalesce(sum(amount) filter(where kind='IN'),0) as cash_in,coalesce(sum(amount) filter(where kind='OUT'),0) as cash_out,count(*) as movement_count
 from public.cash_movements where tenant_id=private.actor_tenant() and cash_shift_id=p_id
)
select jsonb_build_object(
 'methods',jsonb_agg(to_jsonb(methods) order by method),
 'collected',sum(collected),'refunded',sum(refunded),'tips',sum(tips),'refunded_tips',sum(refunded_tips),
 'cash_in',(select cash_in from movements),'cash_out',(select cash_out from movements),'movement_count',(select movement_count from movements),
 'expected_cash',(select opening_cash from public.cash_shifts where id=p_id and tenant_id=private.actor_tenant())+
 sum(case when method='CASH' then collected-refunded else 0 end)+(select cash_in-cash_out from movements)
) from methods;
$$;

create function private.record_cash_movement(p_id uuid,p_shift_id uuid,p_kind text,p_amount numeric,p_reason text,p_expected numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.profiles%rowtype; shift public.cash_shifts%rowtype; existing public.cash_movements%rowtype; available numeric;
begin
select * into actor from public.profiles where id=auth.uid();
if auth.uid() is null or actor.role is null or actor.role not in ('ADMIN','CASHIER') then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
if p_id is null or p_kind is null or p_kind not in ('IN','OUT') or p_amount is null or p_amount<=0 or p_amount>1000000000000 or p_amount<>trunc(p_amount) or p_amount::text in ('NaN','Infinity','-Infinity') or p_reason is null or length(trim(p_reason)) not between 3 and 500 then raise exception 'INVALID_CASH_MOVEMENT'; end if;
perform pg_advisory_xact_lock(hashtextextended(actor.tenant_id::text||':cash-shift',0));
select * into existing from public.cash_movements where id=p_id;
if found then
 if existing.tenant_id=actor.tenant_id and existing.cash_shift_id=p_shift_id and existing.recorded_by=actor.id and existing.kind=p_kind and existing.amount=p_amount and existing.reason=trim(p_reason) then return existing.id; end if;
 raise exception 'MOVEMENT_REQUEST_CONFLICT';
end if;
select * into shift from public.cash_shifts where id=p_shift_id and tenant_id=actor.tenant_id for update;
if not found then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
if shift.status<>'OPEN' then raise exception 'CASH_SHIFT_CLOSED'; end if;
available:=(private.cash_shift_totals(p_shift_id)->>'expected_cash')::numeric;
if p_expected is distinct from available then raise exception 'CASH_SHIFT_CHANGED'; end if;
if p_kind='OUT' and p_amount>available then raise exception 'INSUFFICIENT_SHIFT_CASH'; end if;
insert into public.cash_movements(id,tenant_id,cash_shift_id,kind,amount,reason,recorded_by,recorded_by_name)
values(p_id,actor.tenant_id,p_shift_id,p_kind,p_amount,trim(p_reason),actor.id,actor.full_name);
return p_id;
end $$;
revoke all on function private.record_cash_movement(uuid,uuid,text,numeric,text,numeric) from public,anon;
grant execute on function private.record_cash_movement(uuid,uuid,text,numeric,text,numeric) to authenticated;
create function public.record_cash_movement(p_id uuid,p_shift_id uuid,p_kind text,p_amount numeric,p_reason text,p_expected numeric)
returns uuid language sql security invoker set search_path='' as $$ select private.record_cash_movement(p_id,p_shift_id,p_kind,p_amount,p_reason,p_expected); $$;
revoke all on function public.record_cash_movement(uuid,uuid,text,numeric,text,numeric) from public,anon;
grant execute on function public.record_cash_movement(uuid,uuid,text,numeric,text,numeric) to authenticated;

