do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
 tab uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); line uuid:=gen_random_uuid(); shift uuid:=gen_random_uuid(); pay uuid:=gen_random_uuid();
 o uuid; o2 uuid; u uuid; n integer; feed jsonb; report jsonb:='[]';
begin
begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,f]) x;
 insert into public.tenants(id,name,slug) values(t,'Activity test',t::text),(ft,'Foreign activity test',ft::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Ana','ADMIN'),(c,t,'Carla','CASHIER'),(w,t,'Mateo','WAITER'),(f,ft,'Foreign','ADMIN');
 insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'4'),(tab2,t,'5');
 insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
 insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Food',100);

 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.open_cash_shift(shift,1000);
 perform set_config('request.jwt.claim.sub',w::text,true);
 o:=public.open_table_order(tab);
 perform public.add_order_item(o,p,2,'','{}',line);
 perform public.send_order_items(o,gen_random_uuid(),array[line]);
 perform public.request_order_bill(o);
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.record_cash_movement(gen_random_uuid(),shift,'OUT',100,'Compra de hielo',1000);
 perform public.settle_order(o,pay,'CASH',20,300,200,0);
 o2:=public.open_table_order(tab2);
 update public.orders set status='CANCELLED',cancellation_reason='Mesa equivocada' where id=o2;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.refund_payment(pay,'Cobro duplicado');

 foreach u in array array[a,c] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  select jsonb_agg(to_jsonb(r)) into feed from public.recent_activity(100) r;
  if not feed @> jsonb_build_array(
   jsonb_build_object('entity','orders','operation','INSERT','actor_name','Mateo','summary',jsonb_build_object('table_number','4')),
   jsonb_build_object('entity','order_items','operation','INSERT','summary',jsonb_build_object('product_name','Food','quantity',2,'table_number','4')),
   jsonb_build_object('entity','order_items','operation','UPDATE','summary',jsonb_build_object('status','SENT','previous_status','PENDING')),
   jsonb_build_object('entity','dining_tables','operation','UPDATE','summary',jsonb_build_object('status','BILL_REQUESTED','table_number','4')),
   jsonb_build_object('entity','payments','operation','INSERT','actor_name','Carla','summary',jsonb_build_object('amount',220,'method','CASH','table_number','4')),
   jsonb_build_object('entity','orders','operation','UPDATE','summary',jsonb_build_object('status','CLOSED','previous_status','OPEN')),
   jsonb_build_object('entity','orders','operation','UPDATE','summary',jsonb_build_object('status','CANCELLED','reason','Mesa equivocada','table_number','5')),
   jsonb_build_object('entity','payment_refunds','operation','INSERT','actor_name','Ana','summary',jsonb_build_object('amount',220,'method','CASH','reason','Cobro duplicado','table_number','4')),
   jsonb_build_object('entity','cash_shifts','operation','INSERT','summary',jsonb_build_object('status','OPEN','opening_cash',1000)),
   jsonb_build_object('entity','cash_movements','operation','INSERT','summary',jsonb_build_object('kind','OUT','amount',100,'reason','Compra de hielo'))
  ) then raise exception 'FAIL missing events %',feed; end if;
  -- Sin ruido automático: totales o propina del pedido, mesa ocupada/libre y pago marcado como devuelto.
  if exists(select 1 from jsonb_array_elements(feed) e where e->>'operation'='UPDATE' and e->>'entity'='orders' and e->'summary'->>'status'=e->'summary'->>'previous_status') then raise exception 'FAIL total updates'; end if;
  if exists(select 1 from jsonb_array_elements(feed) e where e->>'operation'='UPDATE' and (e->>'entity'='payments' or (e->>'entity'='dining_tables' and e->'summary'->>'status'<>'BILL_REQUESTED'))) then raise exception 'FAIL automatic updates'; end if;
  if feed::text like '%tenant_id%' or feed::text like '%@%' then raise exception 'FAIL raw rows exposed'; end if;
 end loop;
 report:=report||jsonb_build_array('admin and cashier read events with actor names and minimal summaries, without automatic noise');

 select count(*) into n from public.recent_activity(3);
 if n<>3 then raise exception 'FAIL limit'; end if;
 select count(*) into n from public.recent_activity(0);
 if n<>1 then raise exception 'FAIL minimum limit'; end if;
 report:=report||jsonb_build_array('limit respected and clamped');

 perform set_config('request.jwt.claim.sub',w::text,true);
 begin
  perform public.recent_activity();
  raise exception 'FAIL waiter';
 exception when insufficient_privilege then if sqlerrm<>'ACTIVITY_FORBIDDEN' then raise exception 'FAIL unexpected: %',sqlerrm; end if; end;
 perform set_config('request.jwt.claim.sub',f::text,true);
 select count(*) into n from public.recent_activity(100);
 if n<>0 then raise exception 'FAIL foreign activity'; end if;
 execute 'set local role anon';
 begin
  perform public.recent_activity();
  raise exception 'FAIL anonymous';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('waiter and anon denied; another restaurant sees none of it');

 execute 'reset role';
 raise exception using errcode='ZX001',message='Rollback activity test';
exception when sqlstate 'ZX001' then null; end;
 perform set_config('pos.activity_report',report::text,true);
end $test$;
select current_setting('pos.activity_report')::jsonb as passed_tests;
