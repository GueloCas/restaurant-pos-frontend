create table public.cash_shifts(
 id uuid primary key,
 tenant_id uuid not null references public.tenants(id),
 status text not null default 'OPEN' check(status in ('OPEN','CLOSED')),
 opening_cash numeric not null check(opening_cash>=0 and opening_cash<=1000000000000 and opening_cash=trunc(opening_cash)),
 opened_by uuid not null references public.profiles(id),
 opened_by_name text not null,
 created_at timestamptz not null default now(),
 closed_by uuid references public.profiles(id),
 closed_by_name text,
 closed_at timestamptz,
 counted_cash numeric,
 expected_cash numeric,
 difference numeric,
 notes text,
 closing_totals jsonb,
 unique(tenant_id,id)
);
create unique index one_open_cash_shift on public.cash_shifts(tenant_id) where status='OPEN';
alter table public.cash_shifts enable row level security;
revoke all on public.cash_shifts from anon,authenticated;
grant select on public.cash_shifts to authenticated;
create policy shifts_read on public.cash_shifts for select to authenticated using(tenant_id=private.actor_tenant() and private.actor_role() in ('ADMIN','CASHIER'));
alter table public.payments add column cash_shift_id uuid;
alter table public.payments add constraint payment_cash_shift_fk foreign key(tenant_id,cash_shift_id) references public.cash_shifts(tenant_id,id);
alter table public.payment_refunds add column cash_shift_id uuid;
alter table public.payment_refunds add constraint refund_cash_shift_fk foreign key(tenant_id,cash_shift_id) references public.cash_shifts(tenant_id,id);
create index payments_cash_shift_idx on public.payments(cash_shift_id);
create index refunds_cash_shift_idx on public.payment_refunds(cash_shift_id);
create trigger audit_cash_shifts after insert or update on public.cash_shifts for each row execute function private.audit_operation();

create or replace function private.assign_cash_shift() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if auth.uid() is null or private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text||':cash-shift',0));
select id into new.cash_shift_id from public.cash_shifts where tenant_id=private.actor_tenant() and status='OPEN';
if not found then raise exception 'NO_OPEN_CASH_SHIFT'; end if;
return new;
end $$;
revoke all on function private.assign_cash_shift() from public,anon,authenticated;
create trigger zz_assign_cash_shift before insert on public.payments for each row execute function private.assign_cash_shift();
create trigger zz_assign_cash_shift before insert on public.payment_refunds for each row execute function private.assign_cash_shift();

create or replace function private.lock_order_shift_boundary() returns trigger language plpgsql security invoker set search_path='' as $$
begin
perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text||':cash-shift',0));
return new;
end $$;
revoke all on function private.lock_order_shift_boundary() from public,anon,authenticated;
create trigger aa_lock_order_shift_boundary before insert on public.orders for each row execute function private.lock_order_shift_boundary();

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
)
select jsonb_build_object(
 'methods',jsonb_agg(to_jsonb(methods) order by method),
 'collected',sum(collected),'refunded',sum(refunded),'tips',sum(tips),'refunded_tips',sum(refunded_tips),
 'expected_cash',(select opening_cash from public.cash_shifts where id=p_id and tenant_id=private.actor_tenant())+
 sum(case when method='CASH' then collected-refunded else 0 end)
) from methods;
$$;
revoke all on function private.cash_shift_totals(uuid) from public,anon;
grant execute on function private.cash_shift_totals(uuid) to authenticated;

create or replace function private.open_cash_shift(p_id uuid,p_cash numeric) returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.profiles%rowtype; existing public.cash_shifts%rowtype;
begin
select * into actor from public.profiles where id=auth.uid();
if auth.uid() is null or actor.role is null or actor.role not in ('ADMIN','CASHIER') then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
if p_id is null or p_cash is null or p_cash<0 or p_cash>1000000000000 or p_cash<>trunc(p_cash) or p_cash::text in ('NaN','Infinity','-Infinity') then raise exception 'INVALID_SHIFT_CASH'; end if;
perform pg_advisory_xact_lock(hashtextextended(actor.tenant_id::text||':cash-shift',0));
select * into existing from public.cash_shifts where id=p_id;
if found then
 if existing.tenant_id=actor.tenant_id and existing.opened_by=auth.uid() and existing.opening_cash=p_cash then return existing.id; end if;
 raise exception 'SHIFT_REQUEST_CONFLICT';
end if;
if exists(select 1 from public.cash_shifts where tenant_id=actor.tenant_id and status='OPEN') then raise exception 'CASH_SHIFT_ALREADY_OPEN'; end if;
insert into public.cash_shifts(id,tenant_id,opening_cash,opened_by,opened_by_name) values(p_id,actor.tenant_id,p_cash,actor.id,actor.full_name);
return p_id;
end $$;
revoke all on function private.open_cash_shift(uuid,numeric) from public,anon;
grant execute on function private.open_cash_shift(uuid,numeric) to authenticated;
create function public.open_cash_shift(p_id uuid,p_cash numeric) returns uuid language sql security invoker set search_path='' as $$ select private.open_cash_shift(p_id,p_cash); $$;
revoke all on function public.open_cash_shift(uuid,numeric) from public,anon;
grant execute on function public.open_cash_shift(uuid,numeric) to authenticated;

create or replace function private.close_cash_shift(p_id uuid,p_counted numeric,p_expected numeric,p_notes text) returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.profiles%rowtype; shift public.cash_shifts%rowtype; totals jsonb; expected numeric;
begin
select * into actor from public.profiles where id=auth.uid();
if auth.uid() is null or actor.role is null or actor.role not in ('ADMIN','CASHIER') then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
if p_counted is null or p_counted<0 or p_counted>1000000000000 or p_counted<>trunc(p_counted) or p_counted::text in ('NaN','Infinity','-Infinity') or length(coalesce(p_notes,''))>500 then raise exception 'INVALID_SHIFT_CASH'; end if;
perform pg_advisory_xact_lock(hashtextextended(actor.tenant_id::text||':cash-shift',0));
select * into shift from public.cash_shifts where id=p_id and tenant_id=actor.tenant_id for update;
if not found then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
if shift.status='CLOSED' then
 if shift.counted_cash=p_counted and shift.expected_cash=p_expected and coalesce(shift.notes,'')=trim(coalesce(p_notes,'')) then return shift.id; end if;
 raise exception 'CASH_SHIFT_CLOSED';
end if;
if exists(select 1 from public.orders where tenant_id=actor.tenant_id and status='OPEN') then raise exception 'OPEN_ORDERS_PREVENT_CLOSE'; end if;
totals:=private.cash_shift_totals(p_id); expected:=(totals->>'expected_cash')::numeric;
if p_expected is distinct from expected then raise exception 'CASH_SHIFT_CHANGED'; end if;
if p_counted<>expected and length(trim(coalesce(p_notes,'')))<3 then raise exception 'SHIFT_DIFFERENCE_REASON'; end if;
update public.cash_shifts set status='CLOSED',closed_by=actor.id,closed_by_name=actor.full_name,closed_at=now(),counted_cash=p_counted,expected_cash=expected,difference=p_counted-expected,notes=trim(coalesce(p_notes,'')),closing_totals=totals where id=p_id;
return p_id;
end $$;
revoke all on function private.close_cash_shift(uuid,numeric,numeric,text) from public,anon;
grant execute on function private.close_cash_shift(uuid,numeric,numeric,text) to authenticated;
create function public.close_cash_shift(p_id uuid,p_counted numeric,p_expected numeric,p_notes text) returns uuid language sql security invoker set search_path='' as $$ select private.close_cash_shift(p_id,p_counted,p_expected,p_notes); $$;
revoke all on function public.close_cash_shift(uuid,numeric,numeric,text) from public,anon;
grant execute on function public.close_cash_shift(uuid,numeric,numeric,text) to authenticated;

create function public.cash_shift_state() returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare active public.cash_shifts%rowtype;
begin
if private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
select * into active from public.cash_shifts where tenant_id=private.actor_tenant() and status='OPEN';
return jsonb_build_object(
 'active',case when active.id is null then null else to_jsonb(active)||jsonb_build_object('totals',private.cash_shift_totals(active.id)) end,
 'open_orders',(select count(*) from public.orders where tenant_id=private.actor_tenant() and status='OPEN'),
 'history',coalesce((select jsonb_agg(to_jsonb(s) order by s.closed_at desc,s.id desc) from (select * from public.cash_shifts where tenant_id=private.actor_tenant() and status='CLOSED' order by closed_at desc,id desc limit 20) s),'[]'::jsonb)
);
end $$;
revoke all on function public.cash_shift_state() from public,anon;
grant execute on function public.cash_shift_state() to authenticated;

