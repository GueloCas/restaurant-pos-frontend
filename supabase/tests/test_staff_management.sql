do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); blocked boolean; n integer; report jsonb:='[]';
begin
begin
insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,f]) x;
insert into public.tenants(id,name,slug) values(t,'Staff test',t::text),(ft,'Foreign staff test',ft::text);
insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Admin','ADMIN'),(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER'),(f,ft,'Foreign','ADMIN');
execute 'set local role authenticated';
perform set_config('request.jwt.claim.sub',a::text,true);
perform public.update_staff_profile(w,' Waiter updated ','CASHIER','Waiter','WAITER');
perform public.update_staff_profile(w,'Waiter updated','CASHIER','Waiter','WAITER');
select count(*) into n from public.profiles where id=w and full_name='Waiter updated' and role='CASHIER';
if n<>1 then raise exception 'FAIL update and retry'; end if;
report:=report||jsonb_build_array('admin updates name and role; retry is idempotent');
blocked:=false;
begin perform public.update_staff_profile(w,'Old update','WAITER','Waiter','WAITER'); exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL stale update'; end if;
report:=report||jsonb_build_array('stale edit rejected');
blocked:=false;
begin perform public.update_staff_profile(a,'Admin','CASHIER','Admin','ADMIN'); exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL own demotion'; end if;
report:=report||jsonb_build_array('own administrator role protected');
blocked:=false;
begin perform public.update_staff_profile(w,' ','WAITER','Waiter updated','CASHIER'); exception when raise_exception then blocked:=true; end;
if not blocked then raise exception 'FAIL blank name'; end if;
report:=report||jsonb_build_array('invalid name rejected');
perform set_config('request.jwt.claim.sub',c::text,true);
begin perform public.update_staff_profile(w,'By cashier','ADMIN','Waiter updated','CASHIER'); raise exception 'FAIL cashier'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',f::text,true);
begin perform public.update_staff_profile(w,'Foreign edit','ADMIN','Waiter updated','CASHIER'); raise exception 'FAIL foreign'; exception when insufficient_privilege then null; end;
report:=report||jsonb_build_array('cashier and foreign administrator rejected');
execute 'set local role anon';
begin perform public.update_staff_profile(a,'Anon','ADMIN','Admin','ADMIN'); raise exception 'FAIL anon'; exception when insufficient_privilege then null; end;
report:=report||jsonb_build_array('anonymous rejected');
raise exception using errcode='ZX001',message='Rollback staff tests';
exception when sqlstate 'ZX001' then null; end;
perform set_config('pos.staff_report',report::text,true);
end $test$;
select current_setting('pos.staff_report')::jsonb as passed_tests;
