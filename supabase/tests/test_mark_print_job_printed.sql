-- Marcar comandas impresas: solo admin y cajero del mismo restaurante; nadie puede actualizar print_jobs directamente.
do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); tab uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); food uuid:=gen_random_uuid(); l1 uuid:=gen_random_uuid(); o uuid; job uuid; report jsonb:='[]';
begin
begin
insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[a,c,w,f]) x;
insert into public.tenants(id,name,slug) values(t,'Ticket test',t::text),(ft,'Foreign ticket test',ft::text);
insert into public.profiles(id,tenant_id,full_name,role) values(a,t,'Admin','ADMIN'),(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER'),(f,ft,'Foreign admin','ADMIN');
insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1');
insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
insert into public.products(id,tenant_id,category_id,name,price) values(food,t,cat,'Food',100);
execute 'set local role authenticated';
perform set_config('request.jwt.claim.sub',w::text,true);
o:=public.open_table_order(tab);
perform public.add_order_item(o,food,1,'','{}',l1);
perform public.send_order_items(o,gen_random_uuid(),array[l1]);
select id into job from public.print_jobs where order_id=o;

begin perform public.mark_print_job_printed(job); raise exception 'FAIL waiter marked'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',f::text,true);
begin perform public.mark_print_job_printed(job); raise exception 'FAIL foreign marked'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',c::text,true);
begin update public.print_jobs set status='PRINTED' where id=job; raise exception 'FAIL direct update'; exception when insufficient_privilege then null; end;
if (select status from public.print_jobs where id=job)<>'PENDING' then raise exception 'FAIL job changed'; end if;
report:=report||jsonb_build_array('waiter, foreign tenant and direct updates cannot mark a ticket');

perform public.mark_print_job_printed(job);
perform public.mark_print_job_printed(job);
if (select status from public.print_jobs where id=job)<>'PRINTED' then raise exception 'FAIL cashier mark'; end if;
perform set_config('request.jwt.claim.sub',a::text,true);
perform public.mark_print_job_printed(job);
report:=report||jsonb_build_array('cashier and admin mark it printed, and repeating is harmless');

execute 'set local role anon';
begin perform public.mark_print_job_printed(job); raise exception 'FAIL anonymous'; exception when insufficient_privilege then null; end;
report:=report||jsonb_build_array('anonymous denied');
raise exception using errcode='ZX001',message='Rollback ticket tests';
exception when sqlstate 'ZX001' then null; end;
perform set_config('pos.ticket_report',report::text,true);
end $test$;
select current_setting('pos.ticket_report')::jsonb as passed_tests;
