do $test$
<<refund_payment_test>>
declare c uuid:=gen_random_uuid(); refund_id uuid; payment_id uuid; t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); tab uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); o uuid; first_order uuid; line uuid; result jsonb; detail jsonb; report jsonb:='[]'; blocked boolean; today date:=(now() at time zone 'America/Santiago')::date;
begin
begin
insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,w,f,c]) x;
insert into public.tenants(id,name,slug) values(t,'Sales test',t::text),(ft,'Foreign sales test',ft::text);
insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Admin','ADMIN'),(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER'),(f,ft,'Foreign admin','ADMIN');
insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1');
insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Test','KITCHEN');
insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Product',100);
execute 'set local role authenticated';
perform set_config('request.jwt.claim.sub',a::text,true);
perform public.open_cash_shift(gen_random_uuid(),0); -- desde shared_cash_shifts, cobrar exige un turno abierto
for n in 1..21 loop
o:=public.open_table_order(tab); line:=gen_random_uuid();
if n=1 then first_order:=o; end if;
perform public.add_order_item(o,p,1,'Test note','{}',line);
perform public.send_order_items(o,gen_random_uuid(),array[line]);
perform public.settle_order(o,gen_random_uuid(),'CASH',10,120,100,0);
end loop;
result:=public.sales_history(today,today,0);
if (result->>'count')::int<>21 or (result->>'collected')::numeric<>2310 or (result->>'tips')::numeric<>210 or jsonb_array_length(result->'rows')<>20 then raise exception 'FAIL totals and page'; end if;
report:=report||jsonb_build_array('cashier reads complete period totals beyond first page');
result:=public.sales_history(today,today,1);
if jsonb_array_length(result->'rows')<>1 then raise exception 'FAIL second page'; end if;
report:=report||jsonb_build_array('second page returns remaining payment');
detail:=public.sale_order_detail(first_order);
if (detail->>'total')::numeric<>110 or jsonb_array_length(detail->'items')<>1 or (detail->'payments'->0->>'change')::numeric<>10 then raise exception 'FAIL detail'; end if;
report:=report||jsonb_build_array('detail contains item snapshot price, totals and cash change');
result:=public.sales_history(today-2,today-1,0);
if (result->>'count')::int<>0 or (result->>'collected')::numeric<>0 then raise exception 'FAIL empty dates'; end if;
blocked:=false;
begin perform public.sales_history(today,today-1,0); exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL reversed range'; end if;
report:=report||jsonb_build_array('empty period and invalid date range handled');

select id into payment_id from public.payments where order_id=first_order;
blocked:=false;
begin update public.payments set status='REFUNDED' where id=payment_id; exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL refund bypass'; end if;
blocked:=false;
begin perform public.refund_payment(payment_id,' '); exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL blank reason'; end if;
refund_id:=public.refund_payment(payment_id,'Cliente recibió devolución');
if public.refund_payment(payment_id,'Cliente recibió devolución')<>refund_id then raise exception 'FAIL refund retry'; end if;
if (select count(*) from public.payment_refunds where payment_refunds.payment_id=refund_payment_test.payment_id)<>1 then raise exception 'FAIL duplicated refund'; end if;
result:=public.sales_history(today,today,0);
if (result->>'collected')::numeric<>2200 or (result->>'refunded')::numeric<>110 or (result->>'tips')::numeric<>200 then raise exception 'FAIL refunded totals'; end if;
if (select status from public.orders where id=first_order)<>'CLOSED' then raise exception 'FAIL reopened order'; end if;
if (select count(*) from public.operation_events where entity='payment_refunds' and entity_id=refund_id and actor_id=a)<>1 then raise exception 'FAIL audit'; end if;
report:=report||jsonb_build_array('refund records reason and actor, preserves closed order, updates totals, and retries once');
blocked:=false;
begin perform public.refund_payment(payment_id,'Otro motivo'); exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL changed retry'; end if;
perform set_config('request.jwt.claim.sub',c::text,true);
begin perform public.refund_payment(payment_id,'Cliente recibió devolución'); raise exception 'FAIL cashier refund'; exception when insufficient_privilege then null; end;
if (select count(*) from public.payment_refunds where id=refund_id)<>1 then raise exception 'FAIL cashier read'; end if;
perform set_config('request.jwt.claim.sub',f::text,true);
begin perform public.refund_payment(payment_id,'Cliente recibió devolución'); raise exception 'FAIL foreign refund'; exception when insufficient_privilege then null; end;
report:=report||jsonb_build_array('cashier can read but cannot refund; foreign admin denied');

perform set_config('request.jwt.claim.sub',w::text,true);
begin perform public.sales_history(today,today,0); raise exception 'FAIL waiter'; exception when insufficient_privilege then null; end;
begin perform public.sale_order_detail(first_order); raise exception 'FAIL waiter detail'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',f::text,true);
result:=public.sales_history(today,today,0);
if (result->>'count')::int<>0 then raise exception 'FAIL foreign data'; end if;
begin perform public.sale_order_detail(first_order); raise exception 'FAIL foreign detail'; exception when insufficient_privilege then null; end;
report:=report||jsonb_build_array('waiter denied and foreign tenant isolated');
execute 'set local role anon';
begin perform public.sales_history(today,today,0); raise exception 'FAIL anonymous'; exception when insufficient_privilege then null; end;
report:=report||jsonb_build_array('anonymous denied');
if ('2026-04-05'::date::timestamp at time zone 'America/Santiago')-('2026-04-04'::date::timestamp at time zone 'America/Santiago')<>interval '25 hours' then raise exception 'FAIL DST boundaries'; end if;
report:=report||jsonb_build_array('Chile daylight-saving date boundary spans 25 hours');
raise exception using errcode='ZX001',message='Rollback sales tests';
exception when sqlstate 'ZX001' then null; end;
perform set_config('pos.refund_report',report::text,true);
end $test$;
select current_setting('pos.refund_report')::jsonb as passed_tests;
