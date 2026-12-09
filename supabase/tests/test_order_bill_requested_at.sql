do $test$
declare t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid();
 tab uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); o uuid; l uuid:=gen_random_uuid();
 earlier timestamptz:=now()-interval '20 minutes'; value timestamptz; report jsonb:='[]';
begin
begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[c,w,w2]) x;
 insert into public.tenants(id,name,slug) values(t,'Bill time test',t::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(c,t,'Carla','CASHIER'),(w,t,'Mateo','WAITER'),(w2,t,'Wanda','WAITER');
 insert into public.dining_tables(id,tenant_id,table_number,zone) values(tab,t,'1','Salón'),(tab2,t,'2','Salón');
 insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
 insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Food',100);

 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',w::text,true);
 o:=public.open_table_order(tab);
 perform public.add_order_item(o,p,1,'','{}',l);

 -- Una solicitud rechazada no deja hora.
 begin perform public.request_order_bill(o); raise exception 'FAIL unsent accepted';
 exception when raise_exception then if sqlerrm<>'UNSENT_ITEMS' then raise; end if; end;
 perform public.send_order_items(o,gen_random_uuid(),array[l]);
 perform set_config('request.jwt.claim.sub',w2::text,true);
 begin perform public.request_order_bill(o); raise exception 'FAIL foreign waiter';
 exception when insufficient_privilege then null; end;
 select bill_requested_at into value from public.orders where id=o;
 if value is not null then raise exception 'FAIL time after rejected request'; end if;

 perform set_config('request.jwt.claim.sub',w::text,true);
 perform public.request_order_bill(o);
 select bill_requested_at into value from public.orders where id=o;
 if value is distinct from now() then raise exception 'FAIL time not set %',value; end if;
 report:=report||jsonb_build_array('request_order_bill sets the time; rejected requests do not');

 -- Pedirla de nuevo conserva la hora original.
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 update public.orders set bill_requested_at=earlier where id=o;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.request_order_bill(o);
 select bill_requested_at into value from public.orders where id=o;
 if value is distinct from earlier then raise exception 'FAIL time moved %',value; end if;
 report:=report||jsonb_build_array('asking again keeps the original time');

 -- Nadie la puede mover, borrar ni inventar desde la API.
 foreach value in array array[now()-interval '3 hours', null::timestamptz] loop
  begin update public.orders set bill_requested_at=value where id=o; raise exception 'FAIL client write';
  exception when insufficient_privilege then null; end;
 end loop;
 begin insert into public.orders(tenant_id,table_id,waiter_id,bill_requested_at) values(t,tab2,c,earlier); raise exception 'FAIL client insert';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('clients cannot change, clear or insert the time');

 -- Si la mesa volvió a "ocupada", una nueva solicitud renueva la hora.
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 update public.dining_tables set status='OCCUPIED' where id=tab;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 select bill_requested_at into value from public.open_orders_board() where order_id=o;
 if value is not null then raise exception 'FAIL board shows stale time'; end if;
 update public.orders set bill_requested_at=earlier-interval '1 day' where id=o;
 select bill_requested_at into value from public.orders where id=o;
 if value is distinct from now() then raise exception 'FAIL client chose the time %',value; end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 update public.orders set bill_requested_at=earlier where id=o;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',w::text,true);
 perform public.request_order_bill(o);
 select bill_requested_at into value from public.open_orders_board() where order_id=o;
 if value is distinct from now() then raise exception 'FAIL time not renewed %',value; end if;
 report:=report||jsonb_build_array('the time is always the server one and is renewed after the table leaves bill requested');

 execute 'reset role';
 raise exception using errcode='ZX001',message='Rollback bill time test';
exception when sqlstate 'ZX001' then null; end;
 perform set_config('pos.bill_report',report::text,true);
end $test$;
select current_setting('pos.bill_report')::jsonb as passed_tests;
