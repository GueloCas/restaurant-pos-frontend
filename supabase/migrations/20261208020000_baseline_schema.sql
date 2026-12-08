


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "private"."actor_role"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select role from public.profiles where id = (select auth.uid()) and is_active
$$;


ALTER FUNCTION "private"."actor_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."actor_tenant"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
 select tenant_id from public.profiles where id = (select auth.uid()) and is_active
$$;


ALTER FUNCTION "private"."actor_tenant"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."apply_payment_refund"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
update public.payments set status='REFUNDED' where id=new.payment_id and tenant_id=new.tenant_id;
return null;
end $$;


ALTER FUNCTION "private"."apply_payment_refund"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."assign_cash_shift"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
if auth.uid() is null or private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SHIFT_FORBIDDEN' using errcode='42501'; end if;
perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text||':cash-shift',0));
select id into new.cash_shift_id from public.cash_shifts where tenant_id=private.actor_tenant() and status='OPEN';
if not found then raise exception 'NO_OPEN_CASH_SHIFT'; end if;
return new;
end $$;


ALTER FUNCTION "private"."assign_cash_shift"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."audit_operation"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare row_data jsonb:=case when TG_OP='DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
 insert into public.operation_events(tenant_id,actor_id,entity,entity_id,operation,reason,before_data,after_data)
 values ((row_data->>'tenant_id')::uuid,auth.uid(),TG_TABLE_NAME,(row_data->>'id')::uuid,TG_OP,row_data->>'cancellation_reason',case when TG_OP<>'INSERT' then to_jsonb(old) end,case when TG_OP<>'DELETE' then to_jsonb(new) end);
 return null;
end $$;


ALTER FUNCTION "private"."audit_operation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_edit_item"("target" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
 select exists(select 1 from public.order_items where id=target and cancelled_at is null and status='PENDING' and private.can_edit_order(order_id))
$$;


ALTER FUNCTION "private"."can_edit_item"("target" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_edit_order"("target" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
 select exists(select 1 from public.orders where id=target and tenant_id=(select private.actor_tenant()) and status='OPEN' and ((select private.actor_role()) in ('ADMIN','CASHIER') or ((select private.actor_role())='WAITER' and waiter_id=(select auth.uid()))))
$$;


ALTER FUNCTION "private"."can_edit_order"("target" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cash_shift_totals"("p_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "private"."cash_shift_totals"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor public.profiles%rowtype; shift public.cash_shifts%rowtype; totals jsonb; expected numeric;
begin
select * into actor from public.profiles where id=auth.uid() and is_active;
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


ALTER FUNCTION "private"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."dispatch_order"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare tenant uuid:=private.actor_tenant(); actor uuid:=auth.uid(); actor_role text:=private.actor_role(); parent public.orders;
 previous private.dispatch_requests; ids uuid[]; item record; grp record; selected_count integer; response jsonb; sent_at timestamptz:=now();
begin
 if tenant is null or actor is null or actor_role not in ('ADMIN','WAITER','CASHIER') then raise exception 'Access denied' using errcode='42501'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=tenant for update;
 if not found or (actor_role='WAITER' and parent.waiter_id is distinct from actor) then raise exception 'Access denied' using errcode='42501'; end if;
 if p_request_id is null or p_item_ids is null or cardinality(p_item_ids)<1 or cardinality(p_item_ids)>1000 or array_position(p_item_ids,null) is not null then raise exception 'Invalid dispatch'; end if;
 select array_agg(x order by x) into ids from unnest(p_item_ids) x;
 if cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise exception 'Duplicate dispatch item'; end if;
 select * into previous from private.dispatch_requests where id=p_request_id;
 if found then
  if previous.order_id<>p_order_id or previous.tenant_id<>tenant or previous.item_ids<>ids then raise exception 'REQUEST_CONFLICT'; end if;
  return previous.result;
 end if;
 if parent.status<>'OPEN' then raise exception 'ORDER_NOT_OPEN'; end if;
 perform 1 from public.order_items where id=any(ids) and order_id=p_order_id and tenant_id=tenant and status='PENDING' and cancelled_at is null order by id for update;
 if (select count(*) from public.order_items where id=any(ids) and order_id=p_order_id and tenant_id=tenant and status='PENDING' and cancelled_at is null)<>cardinality(ids) then raise exception 'PENDING_ITEMS_CHANGED'; end if;
 for item in select i.id,i.product_id from public.order_items i where i.id=any(ids) loop
  if not exists(select 1 from public.products p join public.categories c on c.id=p.category_id and c.tenant_id=tenant where p.id=item.product_id and p.tenant_id=tenant and p.is_available is true and c.print_destination in ('KITCHEN','BAR')) then raise exception 'PRODUCT_UNAVAILABLE'; end if;
  if exists(select 1 from public.order_item_modifiers x left join public.modifiers m on m.id=x.modifier_id and m.tenant_id=tenant left join public.product_modifier_groups pg on pg.product_id=item.product_id and pg.modifier_group_id=m.group_id and pg.tenant_id=tenant where x.order_item_id=item.id and (m.id is null or m.is_available is not true or pg.product_id is null)) then raise exception 'MODIFIER_UNAVAILABLE'; end if;
  for grp in select g.* from public.modifier_groups g join public.product_modifier_groups pg on pg.modifier_group_id=g.id and pg.tenant_id=tenant where pg.product_id=item.product_id loop
   select count(*) into selected_count from public.order_item_modifiers x join public.modifiers m on m.id=x.modifier_id where x.order_item_id=item.id and m.group_id=grp.id;
   if selected_count<grp.min_selections or selected_count>grp.max_selections then raise exception 'INVALID_SELECTION: %',grp.name; end if;
  end loop;
 end loop;
 insert into private.dispatch_requests(id,tenant_id,order_id,actor_id,item_ids) values(p_request_id,tenant,p_order_id,actor,ids);
 update public.order_items set status='SENT' where id=any(ids) and order_id=p_order_id and tenant_id=tenant;
 insert into public.print_jobs(tenant_id,order_id,dispatch_id,destination,status,payload)
 select tenant,p_order_id,p_request_id,c.print_destination,'PENDING',
 jsonb_build_object('version',1,'kind','ORDER','dispatch_id',p_request_id,'order_id',p_order_id,'table_number',dt.table_number,'zone',dt.zone,'sent_at',sent_at,'sent_by',actor,
 'items',jsonb_agg(jsonb_build_object('id',i.id,'name',p.name,'quantity',i.quantity,'unit_price',i.unit_price,'notes',i.notes,
 'modifiers',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'extra_price',x.extra_price) order by x.id) from public.order_item_modifiers x where x.order_item_id=i.id),'[]'::jsonb)) order by i.created_at,i.id))
 from public.order_items i join public.products p on p.id=i.product_id and p.tenant_id=tenant
 join public.categories c on c.id=p.category_id and c.tenant_id=tenant
 join public.dining_tables dt on dt.id=parent.table_id and dt.tenant_id=tenant
 where i.id=any(ids) and i.order_id=p_order_id and i.tenant_id=tenant
 group by c.print_destination,dt.table_number,dt.zone;
 select jsonb_build_object('dispatch_id',p_request_id,'item_count',cardinality(ids),'jobs',jsonb_agg(jsonb_build_object('id',id,'destination',destination,'status',status) order by destination)) into response from public.print_jobs where dispatch_id=p_request_id;
 if response->'jobs'='null'::jsonb then raise exception 'No print destination'; end if;
 update private.dispatch_requests set result=response where id=p_request_id;
 return response;
end $$;


ALTER FUNCTION "private"."dispatch_order"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."guard_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare actor text := private.actor_role(); old_json jsonb; new_json jsonb; parent public.orders; item public.order_items;
begin
 if TG_OP='UPDATE' then
  if new.id is distinct from old.id or new.tenant_id is distinct from old.tenant_id then raise exception 'Identity and restaurant cannot be changed' using errcode='42501'; end if;
  if (to_jsonb(new)->'created_at') is distinct from (to_jsonb(old)->'created_at') then raise exception 'Creation date is immutable' using errcode='42501'; end if;
 end if;
 old_json := case when TG_OP='INSERT' then null else to_jsonb(old) end;
 new_json := case when TG_OP='DELETE' then null else to_jsonb(new) end;
 if TG_TABLE_NAME='profiles' and TG_OP in ('UPDATE','DELETE') then
  if old.id=auth.uid() and (TG_OP='DELETE' or new.role is distinct from old.role) then raise exception 'Cannot remove or change your own administrator role' using errcode='42501'; end if;
 end if;
 if TG_TABLE_NAME in ('products','modifiers') and actor='CASHIER' and TG_OP='UPDATE' and (new_json-'is_available') is distinct from (old_json-'is_available') then
  raise exception 'Cashiers may only change availability' using errcode='42501';
 end if;
 if TG_TABLE_NAME='orders' then
  if TG_OP='INSERT' then
   if new.status<>'OPEN' or new.subtotal<>0 or new.tip_amount<>0 or new.total_amount<>0 or new.cancelled_at is not null or new.cancelled_by is not null or new.cancellation_reason is not null then raise exception 'New orders must be open and empty' using errcode='42501'; end if;
  else
   if old.status<>'OPEN' then raise exception 'Finalized orders are immutable' using errcode='42501'; end if;
   if new.waiter_id is distinct from old.waiter_id or new.table_id is distinct from old.table_id then
    if actor not in ('ADMIN','CASHIER') then raise exception 'Only supervisors may reassign orders' using errcode='42501'; end if;
   end if;
   -- Totals will be written by the transactional order/payment functions, not by clients.
   if (new.subtotal,new.total_amount) is distinct from (old.subtotal,old.total_amount) and pg_trigger_depth()=1 then raise exception 'Totals are calculated by the server' using errcode='42501'; end if;
   if new.tip_amount<0 then raise exception 'Invalid tip'; end if;
   if new.tip_amount is distinct from old.tip_amount then
    if actor not in ('ADMIN','CASHIER') then raise exception 'Only supervisors may change tips' using errcode='42501'; end if;
    new.total_amount:=new.subtotal+new.tip_amount;
   end if;
   if new.status='CANCELLED' then
    if actor not in ('ADMIN','CASHIER') or nullif(btrim(new.cancellation_reason),'') is null then raise exception 'Cancellation requires supervisor and reason' using errcode='42501'; end if;
    if exists(select 1 from public.payments where order_id=old.id and status='COMPLETED') then raise exception 'Refund payments before cancellation'; end if;
    new.cancelled_at:=now(); new.cancelled_by:=auth.uid();
   elsif (new.cancelled_at,new.cancelled_by,new.cancellation_reason) is distinct from (old.cancelled_at,old.cancelled_by,old.cancellation_reason) then raise exception 'Cancellation metadata is server managed' using errcode='42501';
   end if;
   if new.total_amount < (select coalesce(sum(amount),0) from public.payments where order_id=old.id and status='COMPLETED') then raise exception 'Order total cannot be below collected payments'; end if;
   if new.status='CLOSED' and (actor not in ('ADMIN','CASHIER') or new.total_amount<=0 or (select coalesce(sum(amount),0) from public.payments where order_id=old.id and status='COMPLETED')<>new.total_amount) then raise exception 'Closing requires full payment' using errcode='42501'; end if;
  end if;
 end if;
 if TG_TABLE_NAME='order_items' then
  select * into parent from public.orders where id=coalesce(new.order_id,old.order_id) for update;
  if parent.status is distinct from 'OPEN' then raise exception 'Order must be open' using errcode='42501'; end if;
  if TG_OP='INSERT' then
   if new.status<>'PENDING' or new.cancelled_at is not null or new.cancelled_by is not null or new.cancellation_reason is not null then raise exception 'Invalid initial item state' using errcode='42501'; end if;
  elsif TG_OP='UPDATE' then
   if new.order_id is distinct from old.order_id or old.cancelled_at is not null then raise exception 'Cannot move or edit cancelled lines' using errcode='42501'; end if;
   if new.cancellation_reason is distinct from old.cancellation_reason then
    if actor not in ('ADMIN','CASHIER') or nullif(btrim(new.cancellation_reason),'') is null then raise exception 'Cancellation requires supervisor and reason' using errcode='42501'; end if;
    if (new_json-array['cancellation_reason','cancelled_at','cancelled_by']) is distinct from (old_json-array['cancellation_reason','cancelled_at','cancelled_by']) then raise exception 'Cancel without changing the line'; end if;
    new.cancelled_at:=now(); new.cancelled_by:=auth.uid();
   elsif (new.cancelled_at,new.cancelled_by) is distinct from (old.cancelled_at,old.cancelled_by) then raise exception 'Cancellation metadata is server managed' using errcode='42501';
   elsif old.status='PENDING' and new.status='SENT' then
    if (new_json-'status') is distinct from (old_json-'status') then raise exception 'Send without changing line content' using errcode='42501'; end if;
   elsif old.status<>'PENDING' then
    if (new_json-'status') is distinct from (old_json-'status') or old.status<>'SENT' or new.status<>'SERVED' then raise exception 'Sent lines can only be served or cancelled' using errcode='42501'; end if;
   elsif new.status not in ('PENDING','SENT') then raise exception 'Invalid line transition' using errcode='42501';
   end if;
  end if;
  if TG_OP='INSERT' or (TG_OP='UPDATE' and old.status='PENDING' and new.status='PENDING' and new.cancelled_at is null) then
   select price into new.unit_price from public.products where id=new.product_id and tenant_id=new.tenant_id and is_available is true;
   if not found then raise exception 'Product is not available'; end if;
  end if;
 end if;
 if TG_TABLE_NAME='order_item_modifiers' then
  -- A parent deletion has already passed its own RLS/guard checks. Its cascading extras no longer have a visible parent.
  if TG_OP='DELETE' and pg_trigger_depth()>1 and not exists(select 1 from public.order_items where id=old.order_item_id) then return old; end if;
  select * into parent from public.orders where id=(select order_id from public.order_items where id=case when TG_OP='DELETE' then old.order_item_id else new.order_item_id end) for update;
  if parent.status is distinct from 'OPEN' then raise exception 'Order must be open' using errcode='42501'; end if;
  select * into item from public.order_items where id=case when TG_OP='DELETE' then old.order_item_id else new.order_item_id end for update;
  if item.status is distinct from 'PENDING' or item.cancelled_at is not null then raise exception 'Only pending lines accept modifier changes' using errcode='42501'; end if;
  if TG_OP='DELETE' then return old; end if;
  if TG_OP='UPDATE' and new.order_item_id<>old.order_item_id then raise exception 'Cannot move modifiers' using errcode='42501'; end if;
  select m.name,m.extra_price into new.name,new.extra_price from public.modifiers m join public.product_modifier_groups pm on pm.modifier_group_id=m.group_id and pm.product_id=item.product_id where m.id=new.modifier_id and m.tenant_id=new.tenant_id and m.is_available is true;
  if not found then raise exception 'Modifier does not belong to this product'; end if;
 end if;
 if TG_TABLE_NAME='payments' then
  if TG_OP='INSERT' then
   select * into parent from public.orders where id=new.order_id for update;
   if parent.status is distinct from 'OPEN' or new.status<>'COMPLETED' or new.amount > parent.total_amount-(select coalesce(sum(amount),0) from public.payments where order_id=new.order_id and status='COMPLETED') then raise exception 'Invalid payment or remaining balance'; end if;
  else
   if actor<>'ADMIN' or old.status<>'COMPLETED' or new.status<>'REFUNDED' or (new_json-'status') is distinct from (old_json-'status') then raise exception 'Only administrator may refund; payment data is immutable' using errcode='42501'; end if;
  end if;
 end if;
 if TG_OP='DELETE' then return old; end if;
 return new;
end $$;


ALTER FUNCTION "private"."guard_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."guard_item_dispatch"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
 if old.status='PENDING' and new.status='SENT' and current_user in ('anon','authenticated') then
  raise exception 'USE_SEND_ORDER_ITEMS' using errcode='42501';
 end if;
 return new;
end $$;


ALTER FUNCTION "private"."guard_item_dispatch"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."guard_payment_refund"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "private"."guard_payment_refund"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."guard_self_deactivation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
 if old.id=auth.uid() and not new.is_active then
  raise exception 'OWN_ACCOUNT' using errcode='42501';
 end if;
 return new;
end $$;


ALTER FUNCTION "private"."guard_self_deactivation"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."guard_table_configuration"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
 if new.id is distinct from old.id or new.tenant_id is distinct from old.tenant_id or new.created_at is distinct from old.created_at then raise exception 'Table identity is immutable' using errcode='42501'; end if;
 if new.table_number is distinct from old.table_number or new.zone is distinct from old.zone then
  if old.status<>'AVAILABLE' or exists(select 1 from public.orders where table_id=old.id and tenant_id=old.tenant_id and status='OPEN') then raise exception 'TABLE_IN_USE'; end if;
 end if;
 return new;
end $$;


ALTER FUNCTION "private"."guard_table_configuration"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."guard_table_status"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
 if private.actor_role()<>'ADMIN' and pg_trigger_depth()=1 then
  if (to_jsonb(new)-'status') is distinct from (to_jsonb(old)-'status') or new.status<>'BILL_REQUESTED' then raise exception 'Only bill requests may be changed by staff' using errcode='42501'; end if;
 end if;
 return new;
end $$;


ALTER FUNCTION "private"."guard_table_status"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."lock_order_shift_boundary"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text||':cash-shift',0));
return new;
end $$;


ALTER FUNCTION "private"."lock_order_shift_boundary"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."lock_refund_payment"("p_payment_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare target_order uuid; result text;
begin
if auth.uid() is null or private.actor_role() is distinct from 'ADMIN' then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select order_id into target_order from public.payments where id=p_payment_id and tenant_id=private.actor_tenant();
if not found then raise exception 'REFUND_FORBIDDEN' using errcode='42501'; end if;
select status into result from public.orders where id=target_order and tenant_id=private.actor_tenant() for update;
perform 1 from public.payments where id=p_payment_id and tenant_id=private.actor_tenant() for update;
return result;
end $$;


ALTER FUNCTION "private"."lock_refund_payment"("p_payment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor public.profiles%rowtype; existing public.cash_shifts%rowtype;
begin
select * into actor from public.profiles where id=auth.uid() and is_active;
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


ALTER FUNCTION "private"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."recalculate_order"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare target uuid; subtotal_value numeric;
begin
 if TG_TABLE_NAME='order_items' then target:=case when TG_OP='DELETE' then old.order_id else new.order_id end;
 else select order_id into target from public.order_items where id=case when TG_OP='DELETE' then old.order_item_id else new.order_item_id end;
 end if;
 if target is null then return null; end if;
 perform 1 from public.orders where id=target for update;
 select coalesce(sum(i.quantity*(i.unit_price+coalesce((select sum(m.extra_price) from public.order_item_modifiers m where m.order_item_id=i.id),0))),0)
 into subtotal_value from public.order_items i where i.order_id=target and i.cancelled_at is null;
 update public.orders set subtotal=subtotal_value,total_amount=subtotal_value+tip_amount where id=target;
 return null;
end $$;


ALTER FUNCTION "private"."recalculate_order"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare actor public.profiles%rowtype; shift public.cash_shifts%rowtype; existing public.cash_movements%rowtype; available numeric;
begin
select * into actor from public.profiles where id=auth.uid() and is_active;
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


ALTER FUNCTION "private"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_refund_record"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
if new.status='REFUNDED' and old.status is distinct from new.status and not exists(
select 1 from public.payment_refunds r where r.payment_id=new.id and r.tenant_id=new.tenant_id and r.amount=new.amount
) then raise exception 'REFUND_REASON_REQUIRED'; end if;
return new;
end $$;


ALTER FUNCTION "private"."require_refund_record"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."set_payment_metadata"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
 new.recorded_by:=auth.uid();
 select tip_amount into new.tip_at_payment from public.orders where id=new.order_id and tenant_id=new.tenant_id;
 if new.payment_method='CASH' and new.cash_received is not null then
  if new.cash_received<new.amount or new.cash_received<>trunc(new.cash_received) or new.cash_received::text in ('NaN','Infinity','-Infinity') then raise exception 'INSUFFICIENT_CASH'; end if;
  new.change_amount:=new.cash_received-new.amount;
 else
  if new.cash_received is not null then raise exception 'Cash only applies to cash payments'; end if;
  new.change_amount:=null;
 end if;
 return new;
end $$;


ALTER FUNCTION "private"."set_payment_metadata"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."sync_table_status"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
 if TG_OP='UPDATE' and old.table_id<>new.table_id then
  update public.dining_tables set status='AVAILABLE' where id=old.table_id;
 end if;
 if TG_OP='INSERT' or new.status is distinct from old.status or new.table_id is distinct from old.table_id then
  update public.dining_tables set status=case when new.status='OPEN' then 'OCCUPIED' else 'AVAILABLE' end where id=new.table_id;
 end if;
 return null;
end $$;


ALTER FUNCTION "private"."sync_table_status"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_order_item"("p_order_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_notes" "text", "p_modifier_ids" "uuid"[], "p_item_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare tenant uuid:=private.actor_tenant(); parent public.orders; existing public.order_items; grp record; chosen integer;
begin
 if tenant is null or auth.uid() is null or not private.can_edit_order(p_order_id) then raise exception 'Access denied' using errcode='42501'; end if;
 select * into parent from public.orders where id=p_order_id and tenant_id=tenant and status='OPEN' for update;
 if not found then raise exception 'Order unavailable' using errcode='42501'; end if;
 if p_item_id is null or p_quantity is null or p_quantity<1 or p_quantity>99 or length(coalesce(p_notes,''))>500 or p_modifier_ids is null then raise exception 'Invalid order item'; end if;
 select * into existing from public.order_items where id=p_item_id;
 if found then
  if existing.order_id<>p_order_id or existing.product_id<>p_product_id or existing.quantity<>p_quantity or existing.notes is distinct from nullif(btrim(p_notes),'') or existing.cancelled_at is not null
   or (select coalesce(array_agg(modifier_id order by modifier_id),'{}'::uuid[]) from public.order_item_modifiers where order_item_id=p_item_id) is distinct from (select coalesce(array_agg(x order by x),'{}'::uuid[]) from unnest(p_modifier_ids) x)
   then raise exception 'REQUEST_CONFLICT'; end if;
  return p_item_id;
 end if;
 if cardinality(p_modifier_ids)<>(select count(distinct x) from unnest(p_modifier_ids) x) then raise exception 'Invalid duplicate modifier'; end if;
 if not exists(select 1 from public.products where id=p_product_id and tenant_id=tenant and is_available is true) then raise exception 'PRODUCT_UNAVAILABLE'; end if;
 if exists(select 1 from unnest(p_modifier_ids) chosen_id where not exists(
  select 1 from public.modifiers m join public.product_modifier_groups pg on pg.modifier_group_id=m.group_id and pg.product_id=p_product_id and pg.tenant_id=tenant
  where m.id=chosen_id and m.tenant_id=tenant and m.is_available is true)) then raise exception 'MODIFIER_UNAVAILABLE'; end if;
 for grp in select g.* from public.modifier_groups g join public.product_modifier_groups pg on pg.modifier_group_id=g.id where pg.product_id=p_product_id and pg.tenant_id=tenant loop
  select count(*) into chosen from public.modifiers where id=any(p_modifier_ids) and group_id=grp.id;
  if chosen<grp.min_selections or chosen>grp.max_selections then raise exception 'INVALID_SELECTION: %',grp.name; end if;
 end loop;
 insert into public.order_items(id,tenant_id,order_id,product_id,quantity,unit_price,notes) values(p_item_id,tenant,p_order_id,p_product_id,p_quantity,0,nullif(btrim(p_notes),''));
 insert into public.order_item_modifiers(tenant_id,order_item_id,modifier_id,name,extra_price)
 select tenant,p_item_id,id,name,extra_price from public.modifiers where id=any(p_modifier_ids) and tenant_id=tenant;
 return p_item_id;
end $$;


ALTER FUNCTION "public"."add_order_item"("p_order_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_notes" "text", "p_modifier_ids" "uuid"[], "p_item_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cash_shift_state"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."cash_shift_state"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ select private.close_cash_shift(p_id,p_counted,p_expected,p_notes); $$;


ALTER FUNCTION "public"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_auth_tenant_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
 select private.actor_tenant()
$$;


ALTER FUNCTION "public"."get_auth_tenant_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ select private.open_cash_shift(p_id,p_cash); $$;


ALTER FUNCTION "public"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."open_table_order"("p_table_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare tenant uuid:=private.actor_tenant(); target public.dining_tables; result uuid;
begin
 if auth.uid() is null or private.actor_role() not in ('ADMIN','WAITER','CASHIER') or tenant is null then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_table_id::text,0));
 select * into target from public.dining_tables where id=p_table_id and tenant_id=tenant;
 if not found then raise exception 'Table not found' using errcode='42501'; end if;
 select id into result from public.orders where table_id=p_table_id and tenant_id=tenant and status='OPEN';
 if found then return result; end if;
 if target.status<>'AVAILABLE' then raise exception 'TABLE_NOT_AVAILABLE'; end if;
 insert into public.orders(tenant_id,table_id,waiter_id) values(tenant,p_table_id,auth.uid()) returning id into result;
 return result;
end $$;


ALTER FUNCTION "public"."open_table_order"("p_table_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."order_print_data"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare result jsonb;
begin
if auth.uid() is null or private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER','WAITER') then raise exception 'PRINT_FORBIDDEN' using errcode='42501'; end if;
select jsonb_build_object('id',o.id,'status',o.status,'created_at',o.created_at,'subtotal',o.subtotal,'tip',o.tip_amount,'total',o.total_amount,
'table_number',t.table_number,'zone',t.zone,
'items',coalesce((select jsonb_agg(jsonb_build_object(
'id',i.id,'name',coalesce(sent.item->>'name',p.name,'Producto'),
'destination',coalesce(sent.destination,c.print_destination),
'quantity',i.quantity,'unit_price',i.unit_price,'notes',i.notes,'status',i.status,
'extras',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'extra_price',x.extra_price) order by x.id) from public.order_item_modifiers x where x.order_item_id=i.id and x.tenant_id=o.tenant_id),'[]'::jsonb)
) order by i.created_at,i.id)
from public.order_items i
left join public.products p on p.id=i.product_id and p.tenant_id=i.tenant_id
left join public.categories c on c.id=p.category_id and c.tenant_id=p.tenant_id
left join lateral (
select j.destination,entry.item from public.print_jobs j cross join lateral jsonb_array_elements(j.payload->'items') as entry(item)
where j.tenant_id=o.tenant_id and j.order_id=o.id and j.dispatch_id is not null and j.destination in ('KITCHEN','BAR') and entry.item->>'id'=i.id::text
order by j.created_at desc,j.id desc limit 1
) sent on i.status<>'PENDING'
where i.order_id=o.id and i.tenant_id=o.tenant_id and i.cancelled_at is null),'[]'::jsonb))
into result from public.orders o join public.dining_tables t on t.id=o.table_id and t.tenant_id=o.tenant_id
where o.id=p_order_id and o.tenant_id=private.actor_tenant();
if result is null then raise exception 'PRINT_FORBIDDEN' using errcode='42501'; end if;
return result;
end $$;


ALTER FUNCTION "public"."order_print_data"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reconcile_dining_table"("p_table_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare tenant uuid:=private.actor_tenant(); previous public.dining_tables; next_status text;
begin
 if auth.uid() is null or tenant is null or coalesce(private.actor_role(),'')<>'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_table_id::text,0));
 select * into previous from public.dining_tables where id=p_table_id and tenant_id=tenant for update;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 if exists(select 1 from public.orders where table_id=p_table_id and tenant_id=tenant and status='OPEN') then
  next_status:=case when previous.status='BILL_REQUESTED' then 'BILL_REQUESTED' else 'OCCUPIED' end;
 else next_status:='AVAILABLE'; end if;
 if previous.status<>next_status then update public.dining_tables set status=next_status where id=p_table_id and tenant_id=tenant; end if;
 return next_status;
end $$;


ALTER FUNCTION "public"."reconcile_dining_table"("p_table_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) RETURNS "uuid"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$ select private.record_cash_movement(p_id,p_shift_id,p_kind,p_amount,p_reason,p_expected); $$;


ALTER FUNCTION "public"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."refund_payment"("p_payment_id" "uuid", "p_reason" "text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."refund_payment"("p_payment_id" "uuid", "p_reason" "text") OWNER TO "postgres";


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


ALTER FUNCTION "public"."request_order_bill"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sale_order_detail"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare result jsonb;
begin
if private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SALES_FORBIDDEN' using errcode='42501'; end if;
select jsonb_build_object('id',o.id,'status',o.status,'subtotal',o.subtotal,'tip',o.tip_amount,'total',o.total_amount,
'items',coalesce((select jsonb_agg(jsonb_build_object(
 'id',i.id,'name',coalesce(p.name,'Producto'),'quantity',i.quantity,'unit_price',i.unit_price,
 'notes',i.notes,'cancelled_at',i.cancelled_at,
 'extras',coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'extra_price',m.extra_price) order by m.id)
 from public.order_item_modifiers m where m.order_item_id=i.id and m.tenant_id=o.tenant_id),'[]'::jsonb)
) order by i.created_at,i.id) from public.order_items i left join public.products p on p.id=i.product_id and p.tenant_id=i.tenant_id where i.order_id=o.id and i.tenant_id=o.tenant_id),'[]'::jsonb),
'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount,'method',p.payment_method,'status',p.status,'created_at',p.created_at,'cash_received',p.cash_received,'change',p.change_amount) order by p.created_at,p.id) from public.payments p where p.order_id=o.id and p.tenant_id=o.tenant_id),'[]'::jsonb))
into result from public.orders o where o.id=p_order_id and o.tenant_id=private.actor_tenant()
and exists(select 1 from public.payments p where p.order_id=o.id and p.tenant_id=o.tenant_id);
if result is null then raise exception 'SALE_NOT_FOUND' using errcode='42501'; end if;
return result;
end $$;


ALTER FUNCTION "public"."sale_order_detail"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sales_history"("p_from" "date", "p_to" "date", "p_page" integer DEFAULT 0) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare result jsonb;
begin
if private.actor_role() is null or private.actor_role() not in ('ADMIN','CASHIER') then raise exception 'SALES_FORBIDDEN' using errcode='42501'; end if;
if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_page is null or p_page<0 or p_page>100000 then raise exception 'INVALID_SALES_RANGE'; end if;
with filtered as materialized (
 select p.id,p.order_id,p.amount,p.payment_method,p.status,p.created_at,p.tip_at_payment,
 t.table_number,t.zone,o.status as order_status
 from public.payments p join public.orders o on o.id=p.order_id and o.tenant_id=p.tenant_id
 left join public.dining_tables t on t.id=o.table_id and t.tenant_id=o.tenant_id
 where p.tenant_id=private.actor_tenant()
 and p.created_at >= (p_from::timestamp at time zone 'America/Santiago')
 and p.created_at < ((p_to+1)::timestamp at time zone 'America/Santiago')
), page as (select * from filtered order by created_at desc,id desc limit 20 offset p_page*20)
select jsonb_build_object(
 'count',(select count(*) from filtered),
 'collected',coalesce((select sum(amount) from filtered where status='COMPLETED'),0),
 'tips',coalesce((select sum(tip_at_payment) from filtered where status='COMPLETED'),0),
 'refunded',coalesce((select sum(amount) from filtered where status='REFUNDED'),0),
 'rows',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'::jsonb)
) into result;
return result;
end $$;


ALTER FUNCTION "public"."sales_history"("p_from" "date", "p_to" "date", "p_page" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_dining_table"("p_table_id" "uuid", "p_table_number" "text", "p_zone" "text", "p_expected_number" "text", "p_expected_zone" "text") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare tenant uuid:=private.actor_tenant(); previous public.dining_tables;
begin
 if auth.uid() is null or tenant is null or coalesce(private.actor_role(),'')<>'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
 if p_table_id is null or p_table_number is null or p_zone is null or length(btrim(p_table_number)) not between 1 and 20 or length(btrim(p_zone)) not between 1 and 60 then raise exception 'INVALID_TABLE'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_table_id::text,0));
 select * into previous from public.dining_tables where id=p_table_id and tenant_id=tenant for update;
 if found then
  if previous.table_number=btrim(p_table_number) and previous.zone=btrim(p_zone) then return previous.id; end if;
  if p_expected_number is distinct from previous.table_number or p_expected_zone is distinct from previous.zone then raise exception 'TABLE_CHANGED'; end if;
  if previous.status<>'AVAILABLE' or exists(select 1 from public.orders where table_id=p_table_id and tenant_id=tenant and status='OPEN') then raise exception 'TABLE_IN_USE'; end if;
  update public.dining_tables set table_number=btrim(p_table_number),zone=btrim(p_zone) where id=p_table_id and tenant_id=tenant;
 else
  if p_expected_number is not null or p_expected_zone is not null then raise exception 'TABLE_CHANGED'; end if;
  insert into public.dining_tables(id,tenant_id,table_number,zone,status) values(p_table_id,tenant,btrim(p_table_number),btrim(p_zone),'AVAILABLE');
 end if;
 return p_table_id;
end $$;


ALTER FUNCTION "public"."save_dining_table"("p_table_id" "uuid", "p_table_number" "text", "p_zone" "text", "p_expected_number" "text", "p_expected_zone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."send_order_items"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
 select private.dispatch_order(p_order_id,p_request_id,p_item_ids)
$$;


ALTER FUNCTION "public"."send_order_items"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_product_modifier_groups"("p_product_id" "uuid", "p_group_ids" "uuid"[], "p_expected_group_ids" "uuid"[]) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare tenant uuid:=private.actor_tenant(); current_ids uuid[]; desired uuid[]; expected uuid[];
begin
 if auth.uid() is null or tenant is null or coalesce(private.actor_role(),'')<>'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
 if p_group_ids is null or p_expected_group_ids is null or array_position(p_group_ids,null) is not null or cardinality(p_group_ids)>100 then raise exception 'INVALID_GROUPS'; end if;
 perform 1 from public.products where id=p_product_id and tenant_id=tenant for update;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 select coalesce(array_agg(id order by id),'{}'::uuid[]) into desired from unnest(p_group_ids) id;
 select coalesce(array_agg(id order by id),'{}'::uuid[]) into expected from unnest(p_expected_group_ids) id;
 if cardinality(desired)<>(select count(distinct id) from unnest(desired) id) then raise exception 'INVALID_GROUPS'; end if;
 select coalesce(array_agg(modifier_group_id order by modifier_group_id),'{}'::uuid[]) into current_ids from public.product_modifier_groups where product_id=p_product_id and tenant_id=tenant;
 if current_ids=desired then return p_product_id; end if;
 if current_ids<>expected then raise exception 'CATALOG_CHANGED'; end if;
 if (select count(*) from public.modifier_groups where tenant_id=tenant and id=any(desired))<>cardinality(desired) then raise exception 'INVALID_GROUPS'; end if;
 if exists(select 1 from public.modifier_groups g where g.id=any(desired) and g.tenant_id=tenant and g.min_selections>(select count(*) from public.modifiers m where m.group_id=g.id and m.tenant_id=tenant and m.is_available is true)) then raise exception 'INSUFFICIENT_OPTIONS'; end if;
 delete from public.product_modifier_groups where product_id=p_product_id and tenant_id=tenant and not(modifier_group_id=any(desired));
 insert into public.product_modifier_groups(tenant_id,product_id,modifier_group_id,sort_order)
 select tenant,p_product_id,id,position::integer from unnest(p_group_ids) with ordinality as selected(id,position)
 on conflict(product_id,modifier_group_id) do update set sort_order=excluded.sort_order;
 return p_product_id;
end $$;


ALTER FUNCTION "public"."set_product_modifier_groups"("p_product_id" "uuid", "p_group_ids" "uuid"[], "p_expected_group_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_staff_active"("p_id" "uuid", "p_active" boolean) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
 if private.actor_role() is distinct from 'ADMIN' then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text || ':staff',0));
 -- Se vuelve a comprobar: otro administrador pudo desactivar a este mientras esperaba el bloqueo.
 if private.actor_role() is distinct from 'ADMIN' or p_active is null then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
 update public.profiles set is_active=p_active where id=p_id and tenant_id=private.actor_tenant();
 if not found then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
end $$;


ALTER FUNCTION "public"."set_staff_active"("p_id" "uuid", "p_active" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."settle_order"("p_order_id" "uuid", "p_payment_id" "uuid", "p_method" "text", "p_tip" numeric, "p_cash_received" numeric, "p_expected_subtotal" numeric, "p_expected_paid" numeric) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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
end $$;


ALTER FUNCTION "public"."settle_order"("p_order_id" "uuid", "p_payment_id" "uuid", "p_method" "text", "p_tip" numeric, "p_cash_received" numeric, "p_expected_subtotal" numeric, "p_expected_paid" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_staff_profile"("p_id" "uuid", "p_name" "text", "p_role" "text", "p_expected_name" "text", "p_expected_role" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare target public.profiles%rowtype;
begin
if private.actor_role() is distinct from 'ADMIN' then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text || ':staff',0));
if private.actor_role() is distinct from 'ADMIN' then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
if p_name is null or length(trim(p_name)) not between 1 and 100 or p_role is null or p_role not in ('ADMIN','WAITER','CASHIER') then raise exception 'INVALID_STAFF'; end if;
select * into target from public.profiles where id=p_id and tenant_id=private.actor_tenant() for update;
if not found then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
if p_id=auth.uid() and p_role <> 'ADMIN' then raise exception 'OWN_ADMIN_ROLE'; end if;
if target.full_name is not distinct from trim(p_name) and target.role=p_role then return; end if;
if target.full_name is distinct from p_expected_name or target.role is distinct from p_expected_role then raise exception 'STAFF_CHANGED'; end if;
update public.profiles set full_name=trim(p_name),role=p_role where id=p_id;
end $$;


ALTER FUNCTION "public"."update_staff_profile"("p_id" "uuid", "p_name" "text", "p_role" "text", "p_expected_name" "text", "p_expected_role" "text") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "private"."dispatch_requests" (
    "id" "uuid" NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "actor_id" "uuid" NOT NULL,
    "item_ids" "uuid"[] NOT NULL,
    "result" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "private"."dispatch_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cash_movements" (
    "id" "uuid" NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "cash_shift_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "reason" "text" NOT NULL,
    "recorded_by" "uuid" NOT NULL,
    "recorded_by_name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "cash_movements_amount_check" CHECK ((("amount" > (0)::numeric) AND ("amount" <= ('1000000000000'::bigint)::numeric) AND ("amount" = "trunc"("amount")))),
    CONSTRAINT "cash_movements_kind_check" CHECK (("kind" = ANY (ARRAY['IN'::"text", 'OUT'::"text"]))),
    CONSTRAINT "cash_movements_reason_check" CHECK ((("length"(TRIM(BOTH FROM "reason")) >= 3) AND ("length"(TRIM(BOTH FROM "reason")) <= 500)))
);


ALTER TABLE "public"."cash_movements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."cash_shifts" (
    "id" "uuid" NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'OPEN'::"text" NOT NULL,
    "opening_cash" numeric NOT NULL,
    "opened_by" "uuid" NOT NULL,
    "opened_by_name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "closed_by" "uuid",
    "closed_by_name" "text",
    "closed_at" timestamp with time zone,
    "counted_cash" numeric,
    "expected_cash" numeric,
    "difference" numeric,
    "notes" "text",
    "closing_totals" "jsonb",
    CONSTRAINT "cash_shifts_opening_cash_check" CHECK ((("opening_cash" >= (0)::numeric) AND ("opening_cash" <= ('1000000000000'::bigint)::numeric) AND ("opening_cash" = "trunc"("opening_cash")))),
    CONSTRAINT "cash_shifts_status_check" CHECK (("status" = ANY (ARRAY['OPEN'::"text", 'CLOSED'::"text"])))
);


ALTER TABLE "public"."cash_shifts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "print_destination" "text" NOT NULL,
    "sort_order" integer DEFAULT 0,
    CONSTRAINT "categories_print_destination_check" CHECK (("print_destination" = ANY (ARRAY['KITCHEN'::"text", 'BAR'::"text"])))
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."dining_tables" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "table_number" "text" NOT NULL,
    "zone" "text" DEFAULT 'Salón'::"text" NOT NULL,
    "status" "text" DEFAULT 'AVAILABLE'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "dining_tables_status_check" CHECK (("status" = ANY (ARRAY['AVAILABLE'::"text", 'OCCUPIED'::"text", 'BILL_REQUESTED'::"text"])))
);


ALTER TABLE "public"."dining_tables" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."modifier_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "min_selections" integer DEFAULT 0 NOT NULL,
    "max_selections" integer DEFAULT 1 NOT NULL,
    CONSTRAINT "modifier_group_selection_limits" CHECK ((("min_selections" >= 0) AND ("max_selections" >= 1) AND ("max_selections" >= "min_selections")))
);


ALTER TABLE "public"."modifier_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."modifiers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "extra_price" numeric(10,2) DEFAULT 0.00 NOT NULL,
    "is_available" boolean DEFAULT true,
    CONSTRAINT "modifier_nonnegative_price" CHECK ((("extra_price" >= (0)::numeric) AND (("extra_price")::"text" <> ALL (ARRAY['NaN'::"text", 'Infinity'::"text", '-Infinity'::"text"]))))
);


ALTER TABLE "public"."modifiers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."operation_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "entity" "text" NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "operation" "text" NOT NULL,
    "reason" "text",
    "before_data" "jsonb",
    "after_data" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."operation_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_item_modifiers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "modifier_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "extra_price" numeric(10,2) DEFAULT 0.00 NOT NULL
);


ALTER TABLE "public"."order_item_modifiers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    "unit_price" numeric(10,2) NOT NULL,
    "notes" "text",
    "status" "text" DEFAULT 'PENDING'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "cancellation_reason" "text",
    "cancelled_at" timestamp with time zone,
    "cancelled_by" "uuid",
    CONSTRAINT "order_items_quantity_check" CHECK (("quantity" > 0)),
    CONSTRAINT "order_items_status_check" CHECK (("status" = ANY (ARRAY['PENDING'::"text", 'SENT'::"text", 'SERVED'::"text"])))
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "table_id" "uuid" NOT NULL,
    "waiter_id" "uuid",
    "status" "text" DEFAULT 'OPEN'::"text" NOT NULL,
    "subtotal" numeric(10,2) DEFAULT 0.00 NOT NULL,
    "tip_amount" numeric(10,2) DEFAULT 0.00 NOT NULL,
    "total_amount" numeric(10,2) DEFAULT 0.00 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "cancellation_reason" "text",
    "cancelled_at" timestamp with time zone,
    "cancelled_by" "uuid",
    CONSTRAINT "orders_status_check" CHECK (("status" = ANY (ARRAY['OPEN'::"text", 'CLOSED'::"text", 'CANCELLED'::"text"])))
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_refunds" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "reason" "text" NOT NULL,
    "refunded_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "cash_shift_id" "uuid",
    CONSTRAINT "payment_refunds_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "payment_refunds_reason_check" CHECK ((("length"(TRIM(BOTH FROM "reason")) >= 3) AND ("length"(TRIM(BOTH FROM "reason")) <= 500)))
);


ALTER TABLE "public"."payment_refunds" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "amount" numeric(10,2) NOT NULL,
    "payment_method" "text" NOT NULL,
    "status" "text" DEFAULT 'COMPLETED'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "recorded_by" "uuid",
    "cash_received" numeric,
    "change_amount" numeric,
    "tip_at_payment" numeric,
    "cash_shift_id" "uuid",
    CONSTRAINT "payments_amount_check" CHECK (("amount" > (0)::numeric)),
    CONSTRAINT "payments_payment_method_check" CHECK (("payment_method" = ANY (ARRAY['CASH'::"text", 'DEBIT'::"text", 'CREDIT'::"text", 'TRANSFER'::"text"]))),
    CONSTRAINT "payments_status_check" CHECK (("status" = ANY (ARRAY['COMPLETED'::"text", 'REFUNDED'::"text"])))
);


ALTER TABLE "public"."payments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."print_jobs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "destination" "text" NOT NULL,
    "payload" "jsonb" NOT NULL,
    "status" "text" DEFAULT 'PENDING'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "order_id" "uuid",
    "dispatch_id" "uuid",
    CONSTRAINT "print_jobs_destination_check" CHECK (("destination" = ANY (ARRAY['KITCHEN'::"text", 'BAR'::"text", 'RECEIPT'::"text"]))),
    CONSTRAINT "print_jobs_status_check" CHECK (("status" = ANY (ARRAY['PENDING'::"text", 'PRINTED'::"text", 'ERROR'::"text"])))
);


ALTER TABLE "public"."print_jobs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_modifier_groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "modifier_group_id" "uuid" NOT NULL,
    "sort_order" integer DEFAULT 0
);


ALTER TABLE "public"."product_modifier_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "category_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "price" numeric(10,2) NOT NULL,
    "is_available" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "products_price_check" CHECK (("price" >= (0)::numeric))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "tenant_id" "uuid" NOT NULL,
    "full_name" "text" NOT NULL,
    "role" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "is_active" boolean DEFAULT true NOT NULL,
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tenants" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."tenants" OWNER TO "postgres";


ALTER TABLE ONLY "private"."dispatch_requests"
    ADD CONSTRAINT "dispatch_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_movements"
    ADD CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_shifts"
    ADD CONSTRAINT "cash_shifts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."cash_shifts"
    ADD CONSTRAINT "cash_shifts_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."dining_tables"
    ADD CONSTRAINT "dining_tables_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dining_tables"
    ADD CONSTRAINT "dining_tables_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."dining_tables"
    ADD CONSTRAINT "dining_tables_tenant_id_table_number_key" UNIQUE ("tenant_id", "table_number");



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."modifiers"
    ADD CONSTRAINT "modifiers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."modifiers"
    ADD CONSTRAINT "modifiers_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."operation_events"
    ADD CONSTRAINT "operation_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."payment_refunds"
    ADD CONSTRAINT "payment_refunds_payment_id_key" UNIQUE ("payment_id");



ALTER TABLE ONLY "public"."payment_refunds"
    ADD CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."print_jobs"
    ADD CONSTRAINT "print_jobs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_product_id_modifier_group_id_key" UNIQUE ("product_id", "modifier_group_id");



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_tenant_id_id_key" UNIQUE ("tenant_id", "id");



ALTER TABLE ONLY "public"."tenants"
    ADD CONSTRAINT "tenants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tenants"
    ADD CONSTRAINT "tenants_slug_key" UNIQUE ("slug");



CREATE INDEX "cash_movements_shift_idx" ON "public"."cash_movements" USING "btree" ("tenant_id", "cash_shift_id", "created_at" DESC, "id" DESC);



CREATE UNIQUE INDEX "one_open_cash_shift" ON "public"."cash_shifts" USING "btree" ("tenant_id") WHERE ("status" = 'OPEN'::"text");



CREATE UNIQUE INDEX "orders_one_open_per_table" ON "public"."orders" USING "btree" ("tenant_id", "table_id") WHERE ("status" = 'OPEN'::"text");



CREATE INDEX "payments_cash_shift_idx" ON "public"."payments" USING "btree" ("cash_shift_id");



CREATE UNIQUE INDEX "print_jobs_dispatch_destination" ON "public"."print_jobs" USING "btree" ("dispatch_id", "destination") WHERE ("dispatch_id" IS NOT NULL);



CREATE INDEX "print_jobs_order_lookup" ON "public"."print_jobs" USING "btree" ("tenant_id", "order_id", "created_at");



CREATE INDEX "refunds_cash_shift_idx" ON "public"."payment_refunds" USING "btree" ("cash_shift_id");



CREATE OR REPLACE TRIGGER "aa_lock_order_shift_boundary" BEFORE INSERT ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."lock_order_shift_boundary"();



CREATE OR REPLACE TRIGGER "apply_payment_refund" AFTER INSERT ON "public"."payment_refunds" FOR EACH ROW EXECUTE FUNCTION "private"."apply_payment_refund"();



CREATE OR REPLACE TRIGGER "audit_cash_movements" AFTER INSERT ON "public"."cash_movements" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "audit_cash_shifts" AFTER INSERT OR UPDATE ON "public"."cash_shifts" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "audit_operation" AFTER INSERT OR DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "audit_operation" AFTER INSERT OR DELETE OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "audit_operation" AFTER INSERT OR DELETE OR UPDATE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "audit_payment_refunds" AFTER INSERT ON "public"."payment_refunds" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "audit_table_changes" AFTER INSERT OR UPDATE ON "public"."dining_tables" FOR EACH ROW EXECUTE FUNCTION "private"."audit_operation"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."modifiers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_item_modifiers" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_changes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "private"."guard_changes"();



CREATE OR REPLACE TRIGGER "guard_item_dispatch" BEFORE UPDATE OF "status" ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."guard_item_dispatch"();



CREATE OR REPLACE TRIGGER "guard_payment_refund" BEFORE INSERT ON "public"."payment_refunds" FOR EACH ROW EXECUTE FUNCTION "private"."guard_payment_refund"();



CREATE OR REPLACE TRIGGER "guard_self_deactivation" BEFORE UPDATE OF "is_active" ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "private"."guard_self_deactivation"();



CREATE OR REPLACE TRIGGER "guard_table_configuration" BEFORE UPDATE ON "public"."dining_tables" FOR EACH ROW EXECUTE FUNCTION "private"."guard_table_configuration"();



CREATE OR REPLACE TRIGGER "guard_table_status" BEFORE UPDATE ON "public"."dining_tables" FOR EACH ROW EXECUTE FUNCTION "private"."guard_table_status"();



CREATE OR REPLACE TRIGGER "recalculate_order" AFTER INSERT OR DELETE OR UPDATE ON "public"."order_item_modifiers" FOR EACH ROW EXECUTE FUNCTION "private"."recalculate_order"();



CREATE OR REPLACE TRIGGER "recalculate_order" AFTER INSERT OR DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."recalculate_order"();



CREATE OR REPLACE TRIGGER "require_refund_record" BEFORE UPDATE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."require_refund_record"();



CREATE OR REPLACE TRIGGER "set_payment_metadata" BEFORE INSERT ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."set_payment_metadata"();



CREATE OR REPLACE TRIGGER "sync_table_status" AFTER INSERT OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."sync_table_status"();



CREATE OR REPLACE TRIGGER "zz_assign_cash_shift" BEFORE INSERT ON "public"."payment_refunds" FOR EACH ROW EXECUTE FUNCTION "private"."assign_cash_shift"();



CREATE OR REPLACE TRIGGER "zz_assign_cash_shift" BEFORE INSERT ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."assign_cash_shift"();



ALTER TABLE ONLY "private"."dispatch_requests"
    ADD CONSTRAINT "dispatch_requests_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "private"."dispatch_requests"
    ADD CONSTRAINT "dispatch_requests_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "private"."dispatch_requests"
    ADD CONSTRAINT "dispatch_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id");



ALTER TABLE ONLY "public"."cash_movements"
    ADD CONSTRAINT "cash_movements_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."cash_movements"
    ADD CONSTRAINT "cash_movements_tenant_id_cash_shift_id_fkey" FOREIGN KEY ("tenant_id", "cash_shift_id") REFERENCES "public"."cash_shifts"("tenant_id", "id");



ALTER TABLE ONLY "public"."cash_movements"
    ADD CONSTRAINT "cash_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id");



ALTER TABLE ONLY "public"."cash_shifts"
    ADD CONSTRAINT "cash_shifts_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."cash_shifts"
    ADD CONSTRAINT "cash_shifts_opened_by_fkey" FOREIGN KEY ("opened_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."cash_shifts"
    ADD CONSTRAINT "cash_shifts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."dining_tables"
    ADD CONSTRAINT "dining_tables_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."modifiers"
    ADD CONSTRAINT "modifiers_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."modifier_groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."modifiers"
    ADD CONSTRAINT "modifiers_group_id_tenant_fk" FOREIGN KEY ("tenant_id", "group_id") REFERENCES "public"."modifier_groups"("tenant_id", "id");



ALTER TABLE ONLY "public"."modifiers"
    ADD CONSTRAINT "modifiers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operation_events"
    ADD CONSTRAINT "operation_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."operation_events"
    ADD CONSTRAINT "operation_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_modifier_id_fkey" FOREIGN KEY ("modifier_id") REFERENCES "public"."modifiers"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_modifier_id_tenant_fk" FOREIGN KEY ("tenant_id", "modifier_id") REFERENCES "public"."modifiers"("tenant_id", "id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_order_item_id_tenant_fk" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "public"."order_items"("tenant_id", "id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_tenant_fk" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "public"."orders"("tenant_id", "id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_tenant_fk" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "public"."dining_tables"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_table_id_tenant_fk" FOREIGN KEY ("tenant_id", "table_id") REFERENCES "public"."dining_tables"("tenant_id", "id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_waiter_id_fkey" FOREIGN KEY ("waiter_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_waiter_id_tenant_fk" FOREIGN KEY ("tenant_id", "waiter_id") REFERENCES "public"."profiles"("tenant_id", "id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payment_cash_shift_fk" FOREIGN KEY ("tenant_id", "cash_shift_id") REFERENCES "public"."cash_shifts"("tenant_id", "id");



ALTER TABLE ONLY "public"."payment_refunds"
    ADD CONSTRAINT "payment_refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id");



ALTER TABLE ONLY "public"."payment_refunds"
    ADD CONSTRAINT "payment_refunds_refunded_by_fkey" FOREIGN KEY ("refunded_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."payment_refunds"
    ADD CONSTRAINT "payment_refunds_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_order_id_tenant_fk" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "public"."orders"("tenant_id", "id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."print_jobs"
    ADD CONSTRAINT "print_jobs_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "private"."dispatch_requests"("id");



ALTER TABLE ONLY "public"."print_jobs"
    ADD CONSTRAINT "print_jobs_order_tenant_fk" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "public"."orders"("tenant_id", "id");



ALTER TABLE ONLY "public"."print_jobs"
    ADD CONSTRAINT "print_jobs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id") REFERENCES "public"."modifier_groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_modifier_group_id_tenant_fk" FOREIGN KEY ("tenant_id", "modifier_group_id") REFERENCES "public"."modifier_groups"("tenant_id", "id");



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_product_id_tenant_fk" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "public"."products"("tenant_id", "id");



ALTER TABLE ONLY "public"."product_modifier_groups"
    ADD CONSTRAINT "product_modifier_groups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_category_id_tenant_fk" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "public"."categories"("tenant_id", "id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payment_refunds"
    ADD CONSTRAINT "refund_cash_shift_fk" FOREIGN KEY ("tenant_id", "cash_shift_id") REFERENCES "public"."cash_shifts"("tenant_id", "id");



CREATE POLICY "admin_manage" ON "public"."categories" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



CREATE POLICY "admin_manage" ON "public"."dining_tables" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



CREATE POLICY "admin_manage" ON "public"."modifier_groups" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



CREATE POLICY "admin_manage" ON "public"."modifiers" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



CREATE POLICY "admin_manage" ON "public"."product_modifier_groups" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



CREATE POLICY "admin_manage" ON "public"."products" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



ALTER TABLE "public"."cash_movements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."cash_shifts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cashier_availability" ON "public"."products" FOR UPDATE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'CASHIER'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'CASHIER'::"text")));



CREATE POLICY "cashier_modifier_availability" ON "public"."modifiers" FOR UPDATE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'CASHIER'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'CASHIER'::"text")));



ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."dining_tables" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "events_read" ON "public"."operation_events" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "extras_manage" ON "public"."order_item_modifiers" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND "private"."can_edit_item"("order_item_id"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND "private"."can_edit_item"("order_item_id")));



CREATE POLICY "extras_read" ON "public"."order_item_modifiers" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (EXISTS ( SELECT 1
   FROM "public"."order_items" "i"
  WHERE ("i"."id" = "order_item_modifiers"."order_item_id")))));



CREATE POLICY "items_delete" ON "public"."order_items" FOR DELETE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ("status" = 'PENDING'::"text") AND ("cancelled_at" IS NULL) AND "private"."can_edit_order"("order_id")));



CREATE POLICY "items_insert" ON "public"."order_items" FOR INSERT TO "authenticated" WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND "private"."can_edit_order"("order_id")));



CREATE POLICY "items_read" ON "public"."order_items" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (EXISTS ( SELECT 1
   FROM "public"."orders" "o"
  WHERE ("o"."id" = "order_items"."order_id")))));



CREATE POLICY "items_update" ON "public"."order_items" FOR UPDATE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND "private"."can_edit_order"("order_id"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND "private"."can_edit_order"("order_id")));



ALTER TABLE "public"."modifier_groups" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."modifiers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "movements_read" ON "public"."cash_movements" FOR SELECT TO "authenticated" USING ((("tenant_id" = "private"."actor_tenant"()) AND ("private"."actor_role"() = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"]))));



ALTER TABLE "public"."operation_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_item_modifiers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "orders_create" ON "public"."orders" FOR INSERT TO "authenticated" WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ("status" = 'OPEN'::"text") AND ((( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) OR ((( SELECT "private"."actor_role"() AS "actor_role") = 'WAITER'::"text") AND ("waiter_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "orders_edit" ON "public"."orders" FOR UPDATE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ("status" = 'OPEN'::"text") AND ((( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) OR ((( SELECT "private"."actor_role"() AS "actor_role") = 'WAITER'::"text") AND ("waiter_id" = ( SELECT "auth"."uid"() AS "uid")))))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ((( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) OR ((( SELECT "private"."actor_role"() AS "actor_role") = 'WAITER'::"text") AND ("waiter_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("status" = 'OPEN'::"text")))));



CREATE POLICY "orders_read" ON "public"."orders" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ((( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) OR ((( SELECT "private"."actor_role"() AS "actor_role") = 'WAITER'::"text") AND ("status" = 'OPEN'::"text")))));



ALTER TABLE "public"."payment_refunds" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payments_insert" ON "public"."payments" FOR INSERT TO "authenticated" WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) AND "private"."can_edit_order"("order_id")));



CREATE POLICY "payments_read" ON "public"."payments" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "payments_refund" ON "public"."payments" FOR UPDATE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



ALTER TABLE "public"."print_jobs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "print_read" ON "public"."print_jobs" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ((( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) OR ((( SELECT "private"."actor_role"() AS "actor_role") = 'WAITER'::"text") AND ("destination" = ANY (ARRAY['KITCHEN'::"text", 'BAR'::"text"]))))));



CREATE POLICY "print_request" ON "public"."print_jobs" FOR INSERT TO "authenticated" WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND ("status" = 'PENDING'::"text") AND ((( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"])) OR ((( SELECT "private"."actor_role"() AS "actor_role") = 'WAITER'::"text") AND ("destination" = ANY (ARRAY['KITCHEN'::"text", 'BAR'::"text"]))))));



ALTER TABLE "public"."product_modifier_groups" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_admin" ON "public"."profiles" TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));



CREATE POLICY "profiles_read" ON "public"."profiles" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (("id" = ( SELECT "auth"."uid"() AS "uid")) OR (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))));



CREATE POLICY "refunds_insert" ON "public"."payment_refunds" FOR INSERT TO "authenticated" WITH CHECK ((("tenant_id" = "private"."actor_tenant"()) AND ("private"."actor_role"() = 'ADMIN'::"text") AND ("refunded_by" = "auth"."uid"())));



CREATE POLICY "refunds_read" ON "public"."payment_refunds" FOR SELECT TO "authenticated" USING ((("tenant_id" = "private"."actor_tenant"()) AND ("private"."actor_role"() = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "request_bill" ON "public"."dining_tables" FOR UPDATE TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (EXISTS ( SELECT 1
   FROM "public"."orders" "o"
  WHERE (("o"."table_id" = "dining_tables"."id") AND "private"."can_edit_order"("o"."id")))))) WITH CHECK (("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")));



CREATE POLICY "shifts_read" ON "public"."cash_shifts" FOR SELECT TO "authenticated" USING ((("tenant_id" = "private"."actor_tenant"()) AND ("private"."actor_role"() = ANY (ARRAY['ADMIN'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "staff_read" ON "public"."categories" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "staff_read" ON "public"."dining_tables" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "staff_read" ON "public"."modifier_groups" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "staff_read" ON "public"."modifiers" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "staff_read" ON "public"."product_modifier_groups" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"]))));



CREATE POLICY "staff_read" ON "public"."products" FOR SELECT TO "authenticated" USING ((("tenant_id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = ANY (ARRAY['ADMIN'::"text", 'WAITER'::"text", 'CASHIER'::"text"]))));



ALTER TABLE "public"."tenants" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tenants_read" ON "public"."tenants" FOR SELECT TO "authenticated" USING (("id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")));



CREATE POLICY "tenants_update" ON "public"."tenants" FOR UPDATE TO "authenticated" USING ((("id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text"))) WITH CHECK ((("id" = ( SELECT "private"."actor_tenant"() AS "actor_tenant")) AND (( SELECT "private"."actor_role"() AS "actor_role") = 'ADMIN'::"text")));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."orders";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."print_jobs";



-- pg_dump escribe los permisos comparando con los valores por defecto de Postgres, no con los
-- ALTER DEFAULT PRIVILEGES de Supabase (que dan todo a anon y authenticated al crear cada objeto).
-- Se quitan aquí para que los GRANT siguientes dejen exactamente los permisos de producción.
REVOKE ALL ON ALL TABLES IN SCHEMA "public", "private" FROM "anon", "authenticated";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public", "private" FROM "anon", "authenticated";
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "public", "private" FROM "anon", "authenticated";



GRANT USAGE ON SCHEMA "private" TO "authenticated";
GRANT USAGE ON SCHEMA "private" TO "service_role";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































REVOKE ALL ON FUNCTION "private"."actor_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."actor_role"() TO "authenticated";
GRANT ALL ON FUNCTION "private"."actor_role"() TO "service_role";



REVOKE ALL ON FUNCTION "private"."actor_tenant"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."actor_tenant"() TO "authenticated";
GRANT ALL ON FUNCTION "private"."actor_tenant"() TO "service_role";



REVOKE ALL ON FUNCTION "private"."apply_payment_refund"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."assign_cash_shift"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."audit_operation"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."can_edit_item"("target" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_edit_item"("target" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."can_edit_order"("target" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_edit_order"("target" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."cash_shift_totals"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."cash_shift_totals"("p_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."dispatch_order"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."dispatch_order"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "private"."guard_changes"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."guard_item_dispatch"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."guard_payment_refund"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."guard_self_deactivation"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."guard_table_configuration"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."guard_table_status"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."lock_order_shift_boundary"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."lock_refund_payment"("p_payment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."lock_refund_payment"("p_payment_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "private"."recalculate_order"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) TO "authenticated";



REVOKE ALL ON FUNCTION "private"."require_refund_record"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."set_payment_metadata"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."sync_table_status"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."add_order_item"("p_order_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_notes" "text", "p_modifier_ids" "uuid"[], "p_item_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_order_item"("p_order_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_notes" "text", "p_modifier_ids" "uuid"[], "p_item_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_order_item"("p_order_id" "uuid", "p_product_id" "uuid", "p_quantity" integer, "p_notes" "text", "p_modifier_ids" "uuid"[], "p_item_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."cash_shift_state"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cash_shift_state"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cash_shift_state"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."close_cash_shift"("p_id" "uuid", "p_counted" numeric, "p_expected" numeric, "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_auth_tenant_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_auth_tenant_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_auth_tenant_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."open_cash_shift"("p_id" "uuid", "p_cash" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."open_table_order"("p_table_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."open_table_order"("p_table_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."open_table_order"("p_table_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."order_print_data"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."order_print_data"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."order_print_data"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."reconcile_dining_table"("p_table_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reconcile_dining_table"("p_table_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reconcile_dining_table"("p_table_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_cash_movement"("p_id" "uuid", "p_shift_id" "uuid", "p_kind" "text", "p_amount" numeric, "p_reason" "text", "p_expected" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."refund_payment"("p_payment_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refund_payment"("p_payment_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."refund_payment"("p_payment_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."request_order_bill"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_order_bill"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."request_order_bill"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sale_order_detail"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sale_order_detail"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sale_order_detail"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sales_history"("p_from" "date", "p_to" "date", "p_page" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sales_history"("p_from" "date", "p_to" "date", "p_page" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sales_history"("p_from" "date", "p_to" "date", "p_page" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_dining_table"("p_table_id" "uuid", "p_table_number" "text", "p_zone" "text", "p_expected_number" "text", "p_expected_zone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_dining_table"("p_table_id" "uuid", "p_table_number" "text", "p_zone" "text", "p_expected_number" "text", "p_expected_zone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_dining_table"("p_table_id" "uuid", "p_table_number" "text", "p_zone" "text", "p_expected_number" "text", "p_expected_zone" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."send_order_items"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."send_order_items"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."send_order_items"("p_order_id" "uuid", "p_request_id" "uuid", "p_item_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_product_modifier_groups"("p_product_id" "uuid", "p_group_ids" "uuid"[], "p_expected_group_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_product_modifier_groups"("p_product_id" "uuid", "p_group_ids" "uuid"[], "p_expected_group_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_product_modifier_groups"("p_product_id" "uuid", "p_group_ids" "uuid"[], "p_expected_group_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_staff_active"("p_id" "uuid", "p_active" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_staff_active"("p_id" "uuid", "p_active" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_staff_active"("p_id" "uuid", "p_active" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."settle_order"("p_order_id" "uuid", "p_payment_id" "uuid", "p_method" "text", "p_tip" numeric, "p_cash_received" numeric, "p_expected_subtotal" numeric, "p_expected_paid" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."settle_order"("p_order_id" "uuid", "p_payment_id" "uuid", "p_method" "text", "p_tip" numeric, "p_cash_received" numeric, "p_expected_subtotal" numeric, "p_expected_paid" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."settle_order"("p_order_id" "uuid", "p_payment_id" "uuid", "p_method" "text", "p_tip" numeric, "p_cash_received" numeric, "p_expected_subtotal" numeric, "p_expected_paid" numeric) TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_staff_profile"("p_id" "uuid", "p_name" "text", "p_role" "text", "p_expected_name" "text", "p_expected_role" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_staff_profile"("p_id" "uuid", "p_name" "text", "p_role" "text", "p_expected_name" "text", "p_expected_role" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_staff_profile"("p_id" "uuid", "p_name" "text", "p_role" "text", "p_expected_name" "text", "p_expected_role" "text") TO "service_role";


















GRANT ALL ON TABLE "public"."cash_movements" TO "service_role";
GRANT SELECT ON TABLE "public"."cash_movements" TO "authenticated";



GRANT ALL ON TABLE "public"."cash_shifts" TO "service_role";
GRANT SELECT ON TABLE "public"."cash_shifts" TO "authenticated";



GRANT ALL ON TABLE "public"."categories" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."categories" TO "authenticated";



GRANT ALL ON TABLE "public"."dining_tables" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."dining_tables" TO "authenticated";



GRANT ALL ON TABLE "public"."modifier_groups" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."modifier_groups" TO "authenticated";



GRANT ALL ON TABLE "public"."modifiers" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."modifiers" TO "authenticated";



GRANT ALL ON TABLE "public"."operation_events" TO "service_role";
GRANT SELECT ON TABLE "public"."operation_events" TO "authenticated";



GRANT ALL ON TABLE "public"."order_item_modifiers" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."order_item_modifiers" TO "authenticated";



GRANT ALL ON TABLE "public"."order_items" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."order_items" TO "authenticated";



GRANT ALL ON TABLE "public"."orders" TO "service_role";
GRANT SELECT,INSERT,UPDATE ON TABLE "public"."orders" TO "authenticated";



GRANT ALL ON TABLE "public"."payment_refunds" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."payment_refunds" TO "authenticated";



GRANT ALL ON TABLE "public"."payments" TO "service_role";
GRANT SELECT,INSERT,UPDATE ON TABLE "public"."payments" TO "authenticated";



GRANT ALL ON TABLE "public"."print_jobs" TO "service_role";
GRANT SELECT ON TABLE "public"."print_jobs" TO "authenticated";



GRANT INSERT("tenant_id") ON TABLE "public"."print_jobs" TO "authenticated";



GRANT INSERT("destination") ON TABLE "public"."print_jobs" TO "authenticated";



GRANT INSERT("payload") ON TABLE "public"."print_jobs" TO "authenticated";



GRANT INSERT("status") ON TABLE "public"."print_jobs" TO "authenticated";



GRANT ALL ON TABLE "public"."product_modifier_groups" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."product_modifier_groups" TO "authenticated";



GRANT ALL ON TABLE "public"."products" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."products" TO "authenticated";



GRANT ALL ON TABLE "public"."profiles" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."profiles" TO "authenticated";



GRANT ALL ON TABLE "public"."tenants" TO "service_role";
GRANT SELECT,UPDATE ON TABLE "public"."tenants" TO "authenticated";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































