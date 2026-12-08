do $test$
declare
 t uuid:=gen_random_uuid(); other_t uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 tab uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid(); foreign_tab uuid:=gen_random_uuid();
 cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
 o uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); line uuid:=gen_random_uuid(); line2 uuid:=gen_random_uuid();
 g uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); extra uuid:=gen_random_uuid(); blocked boolean;
 n integer; report jsonb:='[]'::jsonb; amount numeric;
begin
 begin
  insert into auth.users(id,aud,role,email) values
   (a,'authenticated','authenticated',a::text||'@test.invalid'),(w,'authenticated','authenticated',w::text||'@test.invalid'),
   (w2,'authenticated','authenticated',w2::text||'@test.invalid'),(c,'authenticated','authenticated',c::text||'@test.invalid'),
   (outsider,'authenticated','authenticated',outsider::text||'@test.invalid');
  insert into public.tenants(id,name,slug) values (t,'Temporary permission test',t::text),(other_t,'Other temporary tenant',other_t::text);
  insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Test admin','ADMIN'),(w,t,'Test waiter','WAITER'),(w2,t,'Other waiter','WAITER'),(c,t,'Test cashier','CASHIER'),(outsider,other_t,'Other tenant admin','ADMIN');
  insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1'),(tab2,t,'2'),(foreign_tab,other_t,'1');
  insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Test','KITCHEN');
  insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Test product',100);
  insert into public.orders(id,tenant_id,table_id,waiter_id) values(o,t,tab,w),(o2,t,tab2,w2);
  insert into public.order_items(id,tenant_id,order_id,product_id,quantity,unit_price) values(line,t,o,p,1,9999),(line2,t,o2,p,1,9999);

  insert into public.modifier_groups(id,tenant_id,name) values(g,t,'Test extras');
  insert into public.modifiers(id,tenant_id,group_id,name,extra_price) values(m,t,g,'Test modifier',0);
  insert into public.product_modifier_groups(tenant_id,product_id,modifier_group_id) values(t,p,g);
  insert into public.order_item_modifiers(id,tenant_id,order_item_id,modifier_id,name,extra_price) values(extra,t,line,m,'Client supplied',9999);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',w::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',w,'role','authenticated')::text,true);
  select count(*) into n from public.profiles where id=w;
  if n<>1 then raise exception 'FAIL own profile read'; end if;
  report:=report||jsonb_build_array('waiter reads own profile');
  update public.profiles set role='ADMIN' where id=w;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL privilege escalation'; end if;
  report:=report||jsonb_build_array('waiter cannot change role');
  update public.order_items set quantity=2 where id=line2;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL other waiter order edit'; end if;
  report:=report||jsonb_build_array('waiter cannot edit another waiter order');
  update public.order_items set quantity=2 where id=line;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL own order edit'; end if;
  select total_amount into amount from public.orders where id=o;
  if amount<>200 then raise exception 'FAIL server price/totals: %',amount; end if;
  report:=report||jsonb_build_array('waiter edits own order; server calculates prices and totals');
  select count(*) into n from public.dining_tables where tenant_id=other_t;
  if n<>0 then raise exception 'FAIL tenant isolation'; end if;
  report:=report||jsonb_build_array('other tenant rows hidden');
  begin
   insert into public.orders(tenant_id,table_id,waiter_id) values(t,foreign_tab,w);
   raise exception 'FAIL cross tenant relation accepted';
  exception when foreign_key_violation then null; end;
  report:=report||jsonb_build_array('cross tenant relation rejected');
  begin
   insert into public.payments(tenant_id,order_id,amount,payment_method) values(t,o,200,'CASH');
   raise exception 'FAIL waiter payment accepted';
  exception when insufficient_privilege then null; end;
  report:=report||jsonb_build_array('waiter cannot charge');
  perform public.send_order_items(o,gen_random_uuid(),array[line]);
  begin
   update public.order_items set quantity=3 where id=line;
   raise exception 'FAIL sent line modified';
  exception when insufficient_privilege then null; end;
  report:=report||jsonb_build_array('sent line content immutable');
  delete from public.order_item_modifiers where id=extra;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL sent extras deleted'; end if;
  report:=report||jsonb_build_array('sent line modifiers cannot be deleted');
  begin
   update public.order_items set cancellation_reason='Test cancellation' where id=line;
   raise exception 'FAIL waiter cancellation accepted';
  exception when insufficient_privilege then null; end;
  report:=report||jsonb_build_array('waiter cannot cancel sent lines');

  perform set_config('request.jwt.claim.sub',c::text,true);
  perform public.open_cash_shift(gen_random_uuid(),0); -- desde shared_cash_shifts, cobrar exige un turno abierto
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
  update public.order_items set quantity=2 where id=line2;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL cashier edits another order'; end if;
  report:=report||jsonb_build_array('cashier edits other waiter orders');
  begin
   update public.products set price=1 where id=p;
   raise exception 'FAIL cashier price change accepted';
  exception when insufficient_privilege then null; end;
  update public.products set is_available=false where id=p;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL cashier availability'; end if;
  update public.products set is_available=true where id=p;
  update public.modifiers set is_available=false where id=m;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL modifier availability'; end if;
  report:=report||jsonb_build_array('cashier changes modifier availability');
  insert into public.print_jobs(tenant_id,destination,payload) values(t,'RECEIPT','{}');
  begin
   update public.print_jobs set status='PRINTED' where tenant_id=t;
   raise exception 'FAIL cashier marks print completed';
  exception when insufficient_privilege then null; end;
  report:=report||jsonb_build_array('cashier requests receipt but cannot mark it printed');
  report:=report||jsonb_build_array('cashier changes availability but cannot change prices');
  update public.order_items set cancellation_reason='Temporary test' where id=line;
  select count(*) into n from public.order_items where id=line and cancelled_by=c and cancelled_at is not null;
  if n<>1 then raise exception 'FAIL cancellation audit fields'; end if;
  select total_amount into amount from public.orders where id=o;
  if amount<>0 then raise exception 'FAIL cancelled item remains in total'; end if;
  report:=report||jsonb_build_array('cashier cancellation records actor/time/reason and recalculates total');
  insert into public.payments(tenant_id,order_id,amount,payment_method) values(t,o2,100,'CASH');
  blocked:=false;
  begin
   update public.order_items set cancellation_reason='Cannot cancel paid line' where id=line2;
  exception when raise_exception then blocked:=true; end;
  if not blocked then raise exception 'FAIL total below paid balance'; end if;
  report:=report||jsonb_build_array('cannot reduce total below payments already collected');
  insert into public.payments(tenant_id,order_id,amount,payment_method) values(t,o2,100,'CASH');
  update public.orders set status='CLOSED' where id=o2;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL cashier closes paid order'; end if;
  update public.order_items set quantity=3 where id=line2;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL closed order edited'; end if;
  report:=report||jsonb_build_array('cashier charges/closes; closed order is immutable');
  -- Desde record_payment_refunds, el trigger rechaza el cambio directo (REFUND_REASON_REQUIRED); antes, RLS dejaba 0 filas.
  begin
   update public.payments set status='REFUNDED' where order_id=o2;
   get diagnostics n=row_count;
  exception when raise_exception then n:=0; end;
  if n<>0 then raise exception 'FAIL cashier refund'; end if;
  report:=report||jsonb_build_array('cashier cannot refund');
  select count(*) into n from public.operation_events where tenant_id=t;
  if n<1 then raise exception 'FAIL operation audit'; end if;
  report:=report||jsonb_build_array('operation audit available');
  update public.orders set status='CANCELLED',cancellation_reason='Test order cancellation' where id=o;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL cashier cancels order'; end if;
  insert into public.orders(tenant_id,table_id,waiter_id) values(t,tab,c);
  update public.dining_tables set status='BILL_REQUESTED' where id=tab;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL bill request'; end if;
  report:=report||jsonb_build_array('cashier cancels orders, creates orders and requests bill');

  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  update public.products set price=120 where id=p;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'FAIL admin catalog edit'; end if;
  -- Desde record_payment_refunds, la devolución se hace con refund_payment (motivo obligatorio), no con update directo.
  perform public.refund_payment(x.id,'Devolución de prueba') from public.payments x where x.order_id=o2;
  select count(*) into n from public.payments where order_id=o2 and status='REFUNDED';
  if n<>2 then raise exception 'FAIL admin refund'; end if;
  report:=report||jsonb_build_array('administrator changes catalog and refunds');
  begin
   update public.profiles set role='WAITER' where id=a;
   raise exception 'FAIL admin self demotion';
  exception when insufficient_privilege then null; end;
  report:=report||jsonb_build_array('administrator cannot remove own administrator role');
  execute 'set local role anon';
  begin
   perform 1 from public.profiles;
   raise exception 'FAIL anon read';
  exception when insufficient_privilege then null; end;
  report:=report||jsonb_build_array('unauthenticated access denied');
  raise exception using errcode='ZX001',message='Rollback temporary test fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
 perform set_config('pos.permission_test_report',report::text,true);
end $test$;
select current_setting('pos.permission_test_report')::jsonb as passed_tests;
