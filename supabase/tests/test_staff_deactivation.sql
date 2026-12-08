do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); invited uuid:=gen_random_uuid();
 tab uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); shift uuid:=gen_random_uuid();
 o uuid; u uuid; n integer; rel record; call text; calls text[]; result text; outcomes jsonb:='{}'; report jsonb:='[]';
begin
 begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,a2,c,w,f,invited]) x;
 insert into public.tenants(id,name,slug) values(t,'Temporary deactivation test',t::text),(ft,'Foreign deactivation test',ft::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Admin','ADMIN'),(a2,t,'Second admin','ADMIN'),(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER'),(f,ft,'Foreign','ADMIN');
 insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1'),(tab2,t,'2');
 insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
 insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Food',100);
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.open_cash_shift(shift,1000);
 perform set_config('request.jwt.claim.sub',w::text,true);
 o:=public.open_table_order(tab);
 perform public.add_order_item(o,p,1,'','{}',l);

 -- Solo un administrador activo del mismo restaurante puede cambiar el estado.
 foreach u in array array[w,c,f] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  begin
   perform public.set_staff_active(a2,false);
   raise exception 'FAIL non admin or foreign deactivation';
  exception when insufficient_privilege then null; end;
  update public.profiles set is_active=false where id=a2;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL direct deactivation'; end if;
 end loop;
 execute 'set local role anon';
 begin
  perform public.set_staff_active(a2,false);
  raise exception 'FAIL anonymous deactivation';
 exception when insufficient_privilege then null; end;
 execute 'set local role authenticated';
 report:=report||jsonb_build_array('waiter, cashier, foreign admin and anon cannot deactivate (rpc or direct update)');

 perform set_config('request.jwt.claim.sub',a::text,true);
 begin
  perform public.set_staff_active(a,false);
  raise exception 'FAIL own deactivation';
 exception when insufficient_privilege then if sqlerrm<>'OWN_ACCOUNT' then raise exception 'FAIL unexpected: %',sqlerrm; end if; end;
 begin
  update public.profiles set is_active=false where id=a;
  raise exception 'FAIL own direct deactivation';
 exception when insufficient_privilege then if sqlerrm<>'OWN_ACCOUNT' then raise exception 'FAIL unexpected: %',sqlerrm; end if; end;
 begin
  perform public.set_staff_active(w,null);
  raise exception 'FAIL null state';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('admin cannot deactivate own account; null state rejected');

 calls:=array[
  format('public.send_order_items(%L,%L,array[%L]::uuid[])',o,gen_random_uuid(),l),
  format('public.open_table_order(%L)',tab2),
  format('public.add_order_item(%L,%L,1,%L,%L::uuid[],%L)',o,p,'','{}',gen_random_uuid()),
  format('public.request_order_bill(%L)',o),
  format('public.open_cash_shift(%L,0)',gen_random_uuid()),
  format('public.record_cash_movement(%L,%L,%L,100,%L,1000)',gen_random_uuid(),shift,'IN','Test income'),
  format('public.close_cash_shift(%L,1000,1000,%L)',shift,''),
  'public.cash_shift_state()',
  format('public.settle_order(%L,%L,%L,100,0,100,100)',o,gen_random_uuid(),'CASH'),
  format('public.refund_payment(%L,%L)',gen_random_uuid(),'Test refund'),
  'public.sales_history(current_date,current_date,1)',
  format('public.sale_order_detail(%L)',o),
  format('public.order_print_data(%L)',o),
  format('public.save_dining_table(%L,%L,%L,null,null)',gen_random_uuid(),'9','Hall'),
  format('public.reconcile_dining_table(%L)',tab),
  format('public.set_product_modifier_groups(%L,%L::uuid[],%L::uuid[])',p,'{}','{}'),
  format('public.update_staff_profile(%L,%L,%L,%L,%L)',w,'Changed','WAITER','Waiter','WAITER'),
  format('public.set_staff_active(%L,true)',w),
  'public.get_auth_tenant_id()'
 ];

 perform public.set_staff_active(w,false);
 perform public.set_staff_active(w,false);
 perform public.set_staff_active(c,false);
 perform public.set_staff_active(a2,false);
 select count(*) into n from public.profiles where tenant_id=t and not is_active;
 if n<>3 then raise exception 'FAIL deactivation not saved'; end if;
 report:=report||jsonb_build_array('admin deactivates waiter, cashier and another admin; retry is idempotent');

 foreach u in array array[w,c,a2] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  for rel in select c2.oid::regclass as name from pg_class c2 where c2.relnamespace='public'::regnamespace and c2.relkind in ('r','v','m','p') and has_any_column_privilege(c2.oid,'select') loop
   execute format('select count(*) from %s',rel.name) into n;
   if n<>0 then raise exception 'FAIL inactive user reads % rows from %',n,rel.name; end if;
  end loop;
  foreach call in array calls loop
   begin
    execute 'select ('||call||')::text' into result;
    outcomes:=jsonb_set(outcomes,array[split_part(call,'(',1)],to_jsonb('returned '||coalesce(left(result,160),'null')));
    raise exception using errcode='ZX002',message='undo call';
   exception
    when sqlstate 'ZX002' then null;
    when others then outcomes:=jsonb_set(outcomes,array[split_part(call,'(',1)],to_jsonb(sqlstate||' '||sqlerrm));
   end;
  end loop;
  begin
   insert into public.print_jobs(tenant_id,destination,payload) values(t,'KITCHEN','{}');
   raise exception 'FAIL inactive print insert';
  exception when insufficient_privilege then null; end;
  begin
   insert into public.orders(tenant_id,table_id,waiter_id) values(t,tab2,u);
   raise exception 'FAIL inactive order insert';
  exception when insufficient_privilege then null; end;
  update public.order_items set quantity=5 where id=l;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL inactive item update'; end if;
  update public.profiles set is_active=true where id=u;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL self reactivation'; end if;
  report:=report||jsonb_build_array('inactive '||case when u=w then 'waiter' when u=c then 'cashier' else 'admin' end||' reads zero rows, cannot write or reactivate itself');
  report:=report||jsonb_build_array(jsonb_build_object('rpc_outcomes_'||case when u=w then 'waiter' when u=c then 'cashier' else 'admin' end,outcomes));
  outcomes:='{}';
 end loop;
 execute 'reset role';
 select count(*) into n from public.orders where tenant_id=t;
 if n<>1 then raise exception 'FAIL inactive user changed orders'; end if;
 select count(*) into n from public.cash_movements where tenant_id=t;
 if n<>0 then raise exception 'FAIL inactive user moved cash'; end if;
 execute 'set local role authenticated';

 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.set_staff_active(w,true);
 perform public.set_staff_active(c,true);
 perform public.set_staff_active(a2,true);
 perform set_config('request.jwt.claim.sub',w::text,true);
 select count(*) into n from public.profiles where id=w;
 if n<>1 then raise exception 'FAIL reactivated profile read'; end if;
 perform public.send_order_items(o,gen_random_uuid(),array[l]);
 select count(*) into n from public.print_jobs where order_id=o;
 if n<>1 then raise exception 'FAIL reactivated waiter send'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.record_cash_movement(gen_random_uuid(),shift,'IN',100,'Test income',1000);
 perform set_config('request.jwt.claim.sub',a2::text,true);
 select count(*) into n from public.profiles where tenant_id=t;
 if n<>4 then raise exception 'FAIL reactivated admin read'; end if;
 report:=report||jsonb_build_array('reactivated waiter sends orders, cashier records cash, admin reads staff');

 -- Ruta de la función invite-employee (clave de servicio).
 execute 'set local role service_role';
 perform set_config('request.jwt.claim.sub','',true);
 insert into public.profiles(id,tenant_id,full_name,role) values(invited,t,'Invited','WAITER');
 select count(*) into n from public.profiles where id in (a,invited) and is_active;
 if n<>2 then raise exception 'FAIL service role insert or default'; end if;
 report:=report||jsonb_build_array('service role reads is_active; invited profile starts active');
 raise exception using errcode='ZX001',message='Rollback temporary deactivation test';
 exception when sqlstate 'ZX001' then null; end;
 execute 'reset role';
 perform set_config('pos.deactivation_report',report::text,true);
end $test$;
select current_setting('pos.deactivation_report')::jsonb as passed_tests;
