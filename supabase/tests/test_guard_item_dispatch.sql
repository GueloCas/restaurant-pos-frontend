do $test$
declare t uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); u uuid;
 tab uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); l3 uuid:=gen_random_uuid();
 o uuid; response jsonb; n integer; report jsonb:='[]';
begin
 begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w]) x;
 insert into public.tenants(id,name,slug) values(t,'Temporary dispatch guard test',t::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Admin','ADMIN'),(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER');
 insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'Test');
 insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
 insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Food',100);
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',w::text,true);
 o:=public.open_table_order(tab);
 perform public.add_order_item(o,p,1,'','{}',l);
 perform public.add_order_item(o,p,1,'','{}',l2);
 perform public.add_order_item(o,p,1,'','{}',l3);

 foreach u in array array[w,c,a] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  begin
   update public.order_items set status='SENT' where id=l;
   raise exception 'FAIL direct send accepted';
  exception when insufficient_privilege then
   if sqlerrm<>'USE_SEND_ORDER_ITEMS' then raise exception 'FAIL unexpected rejection: %',sqlerrm; end if;
  end;
 end loop;
 report:=report||jsonb_build_array('waiter, cashier and admin cannot send with a direct update');
 perform set_config('request.jwt.claim.sub',w::text,true);
 begin
  insert into public.order_items(id,tenant_id,order_id,product_id,quantity,unit_price) values(l,t,o,p,1,0)
  on conflict(id) do update set status='SENT';
  raise exception 'FAIL upsert send accepted';
 exception when insufficient_privilege then null; end;
 begin
  update public.order_items set status='SERVED' where id=l;
  raise exception 'FAIL pending served';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.order_items(tenant_id,order_id,product_id,quantity,unit_price,status) values(t,o,p,1,0,'SENT');
  raise exception 'FAIL inserted as sent';
 exception when insufficient_privilege then null; end;
 select count(*) into n from public.order_items where order_id=o and status='PENDING';
 if n<>3 then raise exception 'FAIL line state changed'; end if;
 report:=report||jsonb_build_array('upsert, PENDING to SERVED and insert as SENT rejected');
 update public.order_items set quantity=2 where id=l;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'FAIL pending edit'; end if;
 report:=report||jsonb_build_array('pending line still editable');

 response:=public.send_order_items(o,gen_random_uuid(),array[l]);
 select count(*) into n from public.print_jobs where order_id=o and destination='KITCHEN' and status='PENDING';
 if n<>1 or jsonb_array_length(response->'jobs')<>1 then raise exception 'FAIL print job'; end if;
 select count(*) into n from public.order_items where id=l and status='SENT';
 if n<>1 then raise exception 'FAIL line not sent'; end if;
 report:=report||jsonb_build_array('waiter send_order_items marks SENT and creates print job');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.send_order_items(o,gen_random_uuid(),array[l2]);
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.send_order_items(o,gen_random_uuid(),array[l3]);
 select count(*) into n from public.print_jobs where order_id=o;
 if n<>3 then raise exception 'FAIL supervisor send'; end if;
 report:=report||jsonb_build_array('cashier and admin send_order_items still work');
 perform set_config('request.jwt.claim.sub',w::text,true);
 update public.order_items set status='SERVED' where id=l;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'FAIL mark served'; end if;
 report:=report||jsonb_build_array('SENT to SERVED still works');
 raise exception using errcode='ZX001',message='Rollback temporary dispatch guard test';
 exception when sqlstate 'ZX001' then null; end;
 execute 'reset role';
 perform set_config('pos.dispatch_guard_report',report::text,true);
end $test$;
select current_setting('pos.dispatch_guard_report')::jsonb as passed_tests;
