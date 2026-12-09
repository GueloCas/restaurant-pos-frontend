do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
 sale_tab uuid:=gen_random_uuid(); stale_tab uuid:=gen_random_uuid(); empty_tab uuid:=gen_random_uuid(); freed_tab uuid:=gen_random_uuid(); ghost_tab uuid:=gen_random_uuid(); cancel_tab uuid:=gen_random_uuid(); bill_tab uuid:=gen_random_uuid(); ftab uuid:=gen_random_uuid();
 cat uuid:=gen_random_uuid(); fcat uuid:=gen_random_uuid(); grp uuid:=gen_random_uuid(); extra uuid:=gen_random_uuid();
 product_ids uuid[]:=array(select gen_random_uuid() from generate_series(1,8));
 stale_order uuid:=gen_random_uuid(); empty_order uuid:=gen_random_uuid(); freed_order uuid:=gen_random_uuid(); foreign_order uuid:=gen_random_uuid();
 shift1 uuid:=gen_random_uuid(); shift2 uuid:=gen_random_uuid(); refunded_payment uuid; payment uuid; o uuid; line uuid; cancelled_line uuid; u uuid;
 day date:='2026-03-10'; today date:=(now() at time zone 'America/Santiago')::date;
 sale record; summary jsonb; history jsonb; item jsonb; expected numeric; report jsonb:='[]';
begin
begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,f]) x;
 insert into public.tenants(id,name,slug) values(t,'Summary test',t::text),(ft,'Foreign summary test',ft::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Ana','ADMIN'),(c,t,'Carla','CASHIER'),(w,t,'Mateo','WAITER'),(f,ft,'Foreign','ADMIN');
 insert into public.dining_tables(id,tenant_id,table_number) values
  (sale_tab,t,'1'),(stale_tab,t,'2'),(empty_tab,t,'3'),(freed_tab,t,'4'),(ghost_tab,t,'5'),(cancel_tab,t,'6'),(bill_tab,t,'7'),(ftab,ft,'F1');
 insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN'),(fcat,ft,'Foreign','KITCHEN');
 insert into public.products(id,tenant_id,category_id,name,price)
  select product_ids[n],t,cat,'P'||n,(array[1000,2000,3000,4000,5000,6000,700,100])[n] from generate_series(1,8) n;
 update public.products set is_available=false where id=product_ids[7];
 insert into public.products(tenant_id,category_id,name,price,is_available) values(ft,fcat,'Foreign A',1,false),(ft,fcat,'Foreign B',1,false);
 insert into public.modifier_groups(id,tenant_id,name,min_selections,max_selections) values(grp,t,'Extras',0,1);
 insert into public.modifiers(id,tenant_id,group_id,name,extra_price) values(extra,t,grp,'Egg',500);
 insert into public.product_modifier_groups(tenant_id,product_id,modifier_group_id) values(t,product_ids[1],grp);

 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 -- Un cierre con faltante y después el turno abierto.
 perform public.open_cash_shift(shift1,1000);
 perform public.close_cash_shift(shift1,900,1000,'Faltaron monedas');
 perform public.open_cash_shift(shift2,5000);

 -- Ventas con fecha de pago fija (hora de Chile), incluidos los bordes del día.
 for sale in select * from (values
  (1,2,300,'CASH',    day+time '13:15', true,  false, false),
  (2,1,0,  'DEBIT',   day+time '13:50', false, false, true),
  (3,3,900,'CREDIT',  day+time '21:00', false, false, false),
  (4,1,0,  'TRANSFER',day+time '00:00', false, false, false),
  (5,1,0,  'CASH',    day+time '23:59', false, false, false),
  (6,1,0,  'CASH',    day+time '15:00', false, true,  false),
  (8,1,0,  'CASH',    day+time '13:20', false, false, false),
  (1,5,0,  'CASH',    day-1+time '23:59', false, false, false),
  (1,5,0,  'CASH',    day+1+time '00:00', false, false, false)
 ) v(product,quantity,tip,method,paid_at,with_extra,refund,with_cancelled) loop
  o:=public.open_table_order(sale_tab); line:=gen_random_uuid();
  perform public.add_order_item(o,product_ids[sale.product],sale.quantity,'',case when sale.with_extra then array[extra] else '{}'::uuid[] end,line);
  perform public.send_order_items(o,gen_random_uuid(),array[line]);
  if sale.with_cancelled then
   cancelled_line:=gen_random_uuid();
   perform public.add_order_item(o,product_ids[6],9,'','{}',cancelled_line);
   update public.order_items set cancellation_reason='Prueba' where id=cancelled_line;
  end if;
  update public.orders set tip_amount=sale.tip where id=o;
  payment:=gen_random_uuid();
  insert into public.payments(id,tenant_id,order_id,amount,payment_method,created_at)
   select payment,t,o,total_amount,sale.method,sale.paid_at at time zone 'America/Santiago' from public.orders where id=o;
  update public.orders set status='CLOSED' where id=o;
  if sale.refund then refunded_payment:=payment; end if;
 end loop;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.refund_payment(refunded_payment,'Prueba de devolución');

 history:=public.sales_history(day,day,0);
 summary:=public.admin_day_summary(day);
 if summary->>'day'<>day::text then raise exception 'FAIL day'; end if;
 if (summary->'sales'->>'collected')::numeric<>(history->>'collected')::numeric
  or (summary->'sales'->>'tips')::numeric<>(history->>'tips')::numeric
  or (summary->'sales'->>'refunded')::numeric<>(history->>'refunded')::numeric
  or (summary->'sales'->>'count')::int<>(history->>'count')::int then raise exception 'FAIL differs from sales_history: % / %',summary->'sales',history-'rows'; end if;
 if (summary->'sales'->>'collected')::numeric<>24300 or (summary->'sales'->>'tips')::numeric<>1200 or (summary->'sales'->>'refunded')::numeric<>6000
  or (summary->'sales'->>'count')::int<>7 or (summary->'sales'->>'completed_count')::int<>6 or (summary->'sales'->>'average_ticket')::numeric<>4050 then raise exception 'FAIL sales %',summary->'sales'; end if;
 report:=report||jsonb_build_array('sales match sales_history for the Chile day: collected, tips, refunds, count and average ticket');

 if summary->'by_hour'<>'[{"hour":0,"amount":4000,"count":1},{"hour":13,"amount":5400,"count":3},{"hour":21,"amount":9900,"count":1},{"hour":23,"amount":5000,"count":1}]'::jsonb then raise exception 'FAIL by_hour %',summary->'by_hour'; end if;
 if (select sum((h->>'amount')::numeric) from jsonb_array_elements(summary->'by_hour') h)<>(history->>'collected')::numeric then raise exception 'FAIL by_hour total'; end if;
 report:=report||jsonb_build_array('sales by Chile hour add up to the collected total');

 if (select array_agg(p->>'name' order by n) from jsonb_array_elements(summary->'top_products') with ordinality x(p,n))<>array['P3','P1','P5','P4','P2'] then raise exception 'FAIL top order %',summary->'top_products'; end if;
 item:=summary->'top_products'->1;
 if (item->>'quantity')::int<>2 or (item->>'amount')::numeric<>3000 or (item->>'product_id')::uuid<>product_ids[1] then raise exception 'FAIL top amount with extras %',item; end if;
 report:=report||jsonb_build_array('top 5 products count extras and skip cancelled lines, refunded sales and other days');

 summary:=public.admin_day_summary('2026-01-01');
 if (summary->'sales'->>'collected')::numeric<>0 or (summary->'sales'->>'count')::int<>0 or summary->'sales'->'average_ticket'<>'null'::jsonb
  or summary->'by_hour'<>'[]'::jsonb or summary->'top_products'<>'[]'::jsonb then raise exception 'FAIL empty day %',summary; end if;
 if public.admin_day_summary()->>'day'<>today::text or public.admin_day_summary(null)->>'day'<>today::text then raise exception 'FAIL default day'; end if;
 report:=report||jsonb_build_array('empty day returns zeros; default day is today in Chile');

 -- Situaciones que generan alertas.
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 insert into public.orders(id,tenant_id,table_id,waiter_id,created_at) values
  (stale_order,t,stale_tab,w,now()-interval '5 hours'),
  (empty_order,t,empty_tab,w,now()-interval '31 minutes'),
  (freed_order,t,freed_tab,w,now()-interval '10 minutes'),
  (foreign_order,ft,ftab,f,now()-interval '9 hours');
 insert into public.order_items(tenant_id,order_id,product_id,quantity,unit_price) values(t,stale_order,product_ids[1],1,0);
 update public.dining_tables set status='AVAILABLE' where id=freed_tab;
 update public.dining_tables set status='OCCUPIED' where id=ghost_tab;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',a::text,true);
 o:=public.open_table_order(cancel_tab);
 update public.orders set status='CANCELLED',cancellation_reason='Prueba' where id=o;
 o:=public.open_table_order(bill_tab); line:=gen_random_uuid();
 perform public.add_order_item(o,product_ids[2],1,'','{}',line);
 perform public.send_order_items(o,gen_random_uuid(),array[line]);
 perform public.request_order_bill(o);

 summary:=public.admin_day_summary();
 if summary->'floor'<>'{"tables":7,"occupied":4,"bill_requested":1,"open_orders":4}'::jsonb then raise exception 'FAIL floor %',summary->'floor'; end if;
 expected:=(public.cash_shift_state()->'active'->'totals'->>'expected_cash')::numeric;
 if (summary->'shift'->>'id')::uuid<>shift2 or summary->'shift'->>'opened_by_name'<>'Carla' or (summary->'shift'->>'opening_cash')::numeric<>5000
  or (summary->'shift'->>'expected_cash')::numeric<>expected or summary->'shift'->>'opened_at' is null then raise exception 'FAIL shift %',summary->'shift'; end if;
 report:=report||jsonb_build_array('floor counts and open shift with the same expected cash as cash_shift_state');

 if (select array_agg(x->>'type' order by x->>'type') from jsonb_array_elements(summary->'alerts') x)
  <>array['CANCELLATIONS_TODAY','EMPTY_ORDER','SHIFT_DIFFERENCE','STALE_ORDER','TABLE_MISMATCH','TABLE_MISMATCH','UNAVAILABLE_PRODUCTS'] then raise exception 'FAIL alert set %',summary->'alerts'; end if;
 if summary->'alerts'->0->>'severity'<>'critical' or summary->'alerts'->6->>'severity'<>'info' then raise exception 'FAIL alert priority'; end if;
 if exists(select 1 from jsonb_array_elements(summary->'alerts') x where not (x ?& array['type','severity','message_key','entity_id','params'])) then raise exception 'FAIL alert shape'; end if;
 select x into item from jsonb_array_elements(summary->'alerts') x where x->>'type'='STALE_ORDER';
 if (item->>'entity_id')::uuid<>stale_order or (item->'params'->>'table_id')::uuid<>stale_tab or item->'params'->>'table_number'<>'2' or (item->'params'->>'hours')::int<>4 then raise exception 'FAIL stale %',item; end if;
 select x into item from jsonb_array_elements(summary->'alerts') x where x->>'type'='EMPTY_ORDER';
 if (item->>'entity_id')::uuid<>empty_order or (item->'params'->>'table_id')::uuid<>empty_tab then raise exception 'FAIL empty %',item; end if;
 if not exists(select 1 from jsonb_array_elements(summary->'alerts') x where x->>'message_key'='order_on_free_table' and (x->>'entity_id')::uuid=freed_tab)
  or not exists(select 1 from jsonb_array_elements(summary->'alerts') x where x->>'message_key'='table_without_order' and (x->>'entity_id')::uuid=ghost_tab) then raise exception 'FAIL mismatch %',summary->'alerts'; end if;
 select x into item from jsonb_array_elements(summary->'alerts') x where x->>'type'='SHIFT_DIFFERENCE';
 if (item->>'entity_id')::uuid<>shift1 or item->>'message_key'<>'shift_shortage' or (item->'params'->>'difference')::numeric<>-100 then raise exception 'FAIL difference %',item; end if;
 if not exists(select 1 from jsonb_array_elements(summary->'alerts') x where x->>'type'='UNAVAILABLE_PRODUCTS' and (x->'params'->>'count')::int=1)
  or not exists(select 1 from jsonb_array_elements(summary->'alerts') x where x->>'type'='CANCELLATIONS_TODAY' and (x->'params'->>'count')::int=1) then raise exception 'FAIL counts %',summary->'alerts'; end if;
 report:=report||jsonb_build_array('all alert types with entity, table and counts, ordered by severity; foreign data ignored');

 update public.tenants set settings='{"stale_order_hours":6}' where id=t;
 if public.admin_day_summary()->'alerts' @> '[{"type":"STALE_ORDER"}]' then raise exception 'FAIL threshold 6'; end if;
 -- now() es fijo dentro de la transacción: con 5 horas exactas el pedido todavía no las supera.
 update public.tenants set settings='{"stale_order_hours":5}' where id=t;
 if public.admin_day_summary()->'alerts' @> '[{"type":"STALE_ORDER"}]' then raise exception 'FAIL threshold is strict'; end if;
 update public.tenants set settings='{"stale_order_hours":1}' where id=t;
 select x into item from jsonb_array_elements(public.admin_day_summary()->'alerts') x where x->>'type'='STALE_ORDER';
 if (item->>'entity_id')::uuid<>stale_order or (item->'params'->>'hours')::int<>1 then raise exception 'FAIL threshold 1 %',item; end if;
 report:=report||jsonb_build_array('stale order threshold follows tenants.settings.stale_order_hours (default 4)');

 foreach u in array array[w,c] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  begin
   perform public.admin_day_summary(day);
   raise exception 'FAIL non admin summary';
  exception when insufficient_privilege then if sqlerrm<>'SUMMARY_FORBIDDEN' then raise exception 'FAIL unexpected: %',sqlerrm; end if; end;
 end loop;
 report:=report||jsonb_build_array('waiter and cashier cannot read the summary');

 perform set_config('request.jwt.claim.sub',f::text,true);
 summary:=public.admin_day_summary(day);
 if (summary->'sales'->>'collected')::numeric<>0 or (summary->'sales'->>'count')::int<>0 or summary->'shift'<>'null'::jsonb or summary->'top_products'<>'[]'::jsonb
  or summary->'floor'<>'{"tables":1,"occupied":1,"bill_requested":0,"open_orders":1}'::jsonb then raise exception 'FAIL foreign summary %',summary; end if;
 if (select array_agg(x->>'type' order by x->>'type') from jsonb_array_elements(summary->'alerts') x)<>array['EMPTY_ORDER','STALE_ORDER','UNAVAILABLE_PRODUCTS']
  or exists(select 1 from jsonb_array_elements(summary->'alerts') x where (x->>'entity_id')::uuid in (stale_order,empty_order,freed_tab,ghost_tab,shift1)) then raise exception 'FAIL foreign alerts %',summary->'alerts'; end if;
 report:=report||jsonb_build_array('another restaurant admin sees only its own data');

 execute 'reset role';
 update public.profiles set is_active=false where id=a;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin
  perform public.admin_day_summary();
  raise exception 'FAIL inactive admin';
 exception when insufficient_privilege then null; end;
 execute 'set local role anon';
 begin
  perform public.admin_day_summary();
  raise exception 'FAIL anonymous';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('inactive admin and anon denied');

 execute 'reset role';
 raise exception using errcode='ZX001',message='Rollback summary test';
exception when sqlstate 'ZX001' then null; end;
 perform set_config('pos.summary_report',report::text,true);
end $test$;
select current_setting('pos.summary_report')::jsonb as passed_tests;
