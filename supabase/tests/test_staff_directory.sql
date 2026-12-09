do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); gone uuid:=gen_random_uuid(); f uuid:=gen_random_uuid();
 u uuid; n integer; listing jsonb; report jsonb:='[]';
begin
begin
 insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,gone,f]) x;
 insert into public.tenants(id,name,slug) values(t,'Directory test',t::text),(ft,'Foreign directory test',ft::text);
 insert into public.profiles(id,tenant_id,full_name,role,is_active) values
  (a,t,'Ana','ADMIN',true),(c,t,'Carla','CASHIER',true),(w,t,'Mateo','WAITER',true),(gone,t,'Gloria','WAITER',false),(f,ft,'Foreign','ADMIN',true);
 execute 'set local role authenticated';

 foreach u in array array[a,c,w] loop
  perform set_config('request.jwt.claim.sub',u::text,true);
  select jsonb_agg(to_jsonb(d)) into listing from public.staff_directory() d;
  if jsonb_array_length(listing)<>4 then raise exception 'FAIL directory size'; end if;
  if listing::text like '%Foreign%' then raise exception 'FAIL foreign names'; end if;
  if listing::text like '%@%' then raise exception 'FAIL email exposed'; end if;
  if exists(select 1 from jsonb_array_elements(listing) row_data
   where (select array_agg(key order by key) from jsonb_object_keys(row_data) key)<>array['full_name','id','is_active','role']) then raise exception 'FAIL unexpected columns'; end if;
  if not exists(select 1 from public.staff_directory() d where d.id=gone and not d.is_active) then raise exception 'FAIL inactive colleague'; end if;
 end loop;
 report:=report||jsonb_build_array('admin, cashier and waiter list their restaurant without emails; inactive colleagues are flagged');

 -- La RLS de profiles no cambia.
 perform set_config('request.jwt.claim.sub',w::text,true);
 select count(*) into n from public.profiles;
 if n<>1 then raise exception 'FAIL waiter reads other profiles'; end if;
 report:=report||jsonb_build_array('waiter still reads only its own profile row');

 perform set_config('request.jwt.claim.sub',f::text,true);
 select count(*) into n from public.staff_directory();
 if n<>1 then raise exception 'FAIL foreign directory'; end if;
 perform set_config('request.jwt.claim.sub',gone::text,true);
 select count(*) into n from public.staff_directory();
 if n<>0 then raise exception 'FAIL inactive caller'; end if;
 execute 'set local role anon';
 begin
  perform public.staff_directory();
  raise exception 'FAIL anonymous';
 exception when insufficient_privilege then null; end;
 report:=report||jsonb_build_array('foreign admin sees only its team; inactive gets nothing; anon denied');

 execute 'reset role';
 raise exception using errcode='ZX001',message='Rollback directory test';
exception when sqlstate 'ZX001' then null; end;
 perform set_config('pos.directory_report',report::text,true);
end $test$;
select current_setting('pos.directory_report')::jsonb as passed_tests;
