do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
 tab1 uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid(); tab3 uuid:=gen_random_uuid(); ftab uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
 o1 uuid:=gen_random_uuid(); o2 uuid; o3 uuid; fo uuid; l1 uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); l3 uuid:=gen_random_uuid(); l4 uuid:=gen_random_uuid(); l5 uuid:=gen_random_uuid();
 u uuid; n integer; first record; board record; report jsonb:='[]';
begin
begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,w2,f]) x;
 insert into public.tenants(id,name,slug) values(t,'Board test',t::text),(ft,'Foreign board test',ft::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Ana','ADMIN'),(c,t,'Carla','CASHIER'),(w,t,'Mateo','WAITER'),(w2,t,'Wanda','WAITER'),(f,ft,'Foreign','ADMIN');
 insert into public.dining_tables(id,tenant_id,table_number,zone) values(tab1,t,'1','Salón'),(tab2,t,'2','Terraza'),(tab3,t,'3','Salón'),(ftab,ft,'1','Salón');
 insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
 insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Food',100);
 -- Pedido antiguo de Mateo (sin cuenta pedida), para comprobar el orden.
 insert into public.orders(id,tenant_id,table_id,waiter_id,created_at) values(o1,t,tab1,w,now()-interval '2 hours');

 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',f::text,true);
 fo:=public.open_table_order(ftab);

 perform set_config('request.jwt.claim.sub',w::text,true);
 perform public.add_order_item(o1,p,1,'','{}',l1);
 perform public.add_order_item(o1,p,2,'','{}',l2);
 perform public.add_order_item(o1,p,1,'','{}',l3);
 perform public.add_order_item(o1,p,1,'','{}',l4);
 perform public.send_order_items(o1,gen_random_uuid(),array[l2,l3,l4]);
 update public.order_items set status='SERVED' where id=l3;
 perform set_config('request.jwt.claim.sub',c::text,true);
 update public.order_items set cancellation_reason='Prueba' where id=l4;

 perform set_config('request.jwt.claim.sub',w2::text,true);
 o2:=public.open_table_order(tab2);
 perform public.add_order_item(o2,p,3,'','{}',l5);
 perform public.send_order_items(o2,gen_random_uuid(),array[l5]);
 perform public.request_order_bill(o2);

 -- Un pedido anulado no aparece.
 perform set_config('request.jwt.claim.sub',a::text,true);
 o3:=public.open_table_order(tab3);
 update public.orders set status='CANCELLED',cancellation_reason='Prueba' where id=o3;

 foreach u in array array[a,c,w,w2] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  select count(*) into n from public.open_orders_board();
  if n<>2 then raise exception 'FAIL board rows %',n; end if;
  select * into first from public.open_orders_board() limit 1;
  if first.order_id<>o2 or not first.bill_requested then raise exception 'FAIL bill requested first'; end if;
 end loop;
 report:=report||jsonb_build_array('every role sees all open orders, bill requested first, cancelled excluded');

 -- Entre cuentas pedidas manda la hora de la solicitud, no la apertura del pedido (o1 es el más antiguo).
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 update public.dining_tables set status='BILL_REQUESTED' where id=tab1;
 update public.orders set bill_requested_at=now()-interval '1 minute' where id=o1;
 update public.orders set bill_requested_at=now()-interval '10 minutes' where id=o2;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 select * into first from public.open_orders_board() limit 1;
 if first.order_id<>o2 or first.bill_requested_at is distinct from now()-interval '10 minutes' then raise exception 'FAIL order by bill time %',to_jsonb(first); end if;
 -- Sin cuenta pedida no se devuelve la hora, aunque quede guardada.
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 update public.dining_tables set status='OCCUPIED' where id=tab1;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 select * into board from public.open_orders_board() b where b.order_id=o1;
 if board.bill_requested or board.bill_requested_at is not null then raise exception 'FAIL time without request %',to_jsonb(board); end if;
 report:=report||jsonb_build_array('bill requested orders sort by request time, which is only returned for them');

 perform set_config('request.jwt.claim.sub',w2::text,true);
 select * into board from public.open_orders_board() b where b.order_id=o1;
 if board.waiter_id<>w or board.waiter_name<>'Mateo' or board.table_id<>tab1 or board.table_number<>'1' or board.zone<>'Salón' or board.table_status<>'OCCUPIED' or board.bill_requested then raise exception 'FAIL row data %',to_jsonb(board); end if;
 if board.items_pending<>1 or board.items_sent<>1 or board.items_served<>1 or board.oldest_pending_at is null then raise exception 'FAIL item counts %',to_jsonb(board); end if;
 if board.subtotal<>400 or board.total_amount<>400 then raise exception 'FAIL totals %',to_jsonb(board); end if;
 select * into board from public.open_orders_board() b where b.order_id=o2;
 if board.items_pending<>0 or board.items_sent<>1 or board.oldest_pending_at is not null or board.total_amount<>300 then raise exception 'FAIL second row %',to_jsonb(board); end if;
 report:=report||jsonb_build_array('waiter sees another waiter name, line counts by status without cancelled lines, and totals');

 perform set_config('request.jwt.claim.sub',f::text,true);
 select count(*) into n from public.open_orders_board() b where b.order_id<>fo;
 if n<>0 then raise exception 'FAIL foreign board'; end if;
 select count(*) into n from public.open_orders_board();
 if n<>1 then raise exception 'FAIL foreign own board'; end if;
 execute 'reset role';
 update public.profiles set is_active=false where id=w2;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',w2::text,true);
 select count(*) into n from public.open_orders_board();
 if n<>0 then raise exception 'FAIL inactive board'; end if;
 execute 'set local role anon';
 begin
  perform public.open_orders_board();
  raise exception 'FAIL anonymous';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('tenants are isolated; inactive gets nothing; anon denied');

 execute 'reset role';
 raise exception using errcode='ZX001',message='Rollback board test';
exception when sqlstate 'ZX001' then null; end;
 perform set_config('pos.board_report',report::text,true);
end $test$;
select current_setting('pos.board_report')::jsonb as passed_tests;
