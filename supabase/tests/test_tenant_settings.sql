do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
 u uuid; n integer; bad text; value jsonb; report jsonb:='[]';
begin
begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,f]) x;
 insert into public.tenants(id,name,slug) values(t,'Settings test',t::text),(ft,'Foreign settings test',ft::text);
 insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Admin','ADMIN'),(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER'),(f,ft,'Foreign','ADMIN');
 select settings into value from public.tenants where id=t;
 if value<>'{}'::jsonb then raise exception 'FAIL default settings'; end if;
 report:=report||jsonb_build_array('new restaurant starts with empty settings');

 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',a::text,true);
 update public.tenants set settings='{"stale_order_hours":6}' where id=t;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'FAIL admin update'; end if;
 update public.tenants set settings='{"stale_order_hours":9}' where id=ft;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'FAIL admin changed another restaurant'; end if;
 report:=report||jsonb_build_array('admin changes only the settings of its own restaurant');

 foreach u in array array[c,w,f] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  update public.tenants set settings='{"stale_order_hours":1}' where id=t;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL non admin or foreign update'; end if;
 end loop;
 perform set_config('request.jwt.claim.sub',w::text,true);
 select settings->'stale_order_hours' into value from public.tenants where id=t;
 if value is distinct from '6'::jsonb then raise exception 'FAIL staff cannot read settings'; end if;
 execute 'set local role anon';
 begin
  update public.tenants set settings='{}' where id=t;
  raise exception 'FAIL anonymous update';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('waiter, cashier, foreign admin and anon cannot change settings; staff can read them');

 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',a::text,true);
 foreach bad in array array['[]','"x"','null','{"stale_order_hours":0}','{"stale_order_hours":169}','{"stale_order_hours":2.5}','{"stale_order_hours":"4"}','{"stale_order_hours":null}'] loop
  begin
   update public.tenants set settings=bad::jsonb where id=t;
   raise exception 'FAIL accepted settings %',bad;
  exception when check_violation then null; end;
 end loop;
 begin
  update public.tenants set settings=null where id=t;
  raise exception 'FAIL null settings';
 exception when not_null_violation then null; end;
 update public.tenants set settings='{}' where id=t;
 report:=report||jsonb_build_array('invalid settings rejected; hours must be an integer between 1 and 168');

 execute 'reset role';
 raise exception using errcode='ZX001',message='Rollback settings test';
exception when sqlstate 'ZX001' then null; end;
 perform set_config('pos.settings_report',report::text,true);
end $test$;
select current_setting('pos.settings_report')::jsonb as passed_tests;
