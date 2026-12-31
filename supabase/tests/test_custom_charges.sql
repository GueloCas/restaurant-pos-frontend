-- Cargo manual: admin, cajero y el mesero del pedido; con destino genera comanda y sin destino queda listo para cobrar.
do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); tab uuid:=gen_random_uuid(); corkage uuid:=gen_random_uuid(); dish uuid:=gen_random_uuid(); o uuid; data jsonb; report jsonb:='[]';
begin
begin
insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[w,w2,c,f]) x;
insert into public.tenants(id,name,slug) values(t,'Charge test',t::text),(ft,'Foreign charge test',ft::text);
insert into public.profiles(id,tenant_id,full_name,role) values(w,t,'Waiter','WAITER'),(w2,t,'Other waiter','WAITER'),(c,t,'Cashier','CASHIER'),(f,ft,'Foreign admin','ADMIN');
insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1');
execute 'set local role authenticated';
perform set_config('request.jwt.claim.sub',w::text,true);
o:=public.open_table_order(tab);
perform set_config('request.jwt.claim.sub',w2::text,true);
begin perform public.add_custom_charge(o,gen_random_uuid(),'Descorche',5000,1,null); raise exception 'FAIL other waiter'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',w::text,true);
perform public.add_custom_charge(o,gen_random_uuid(),'Envase',300,1,null);
perform set_config('request.jwt.claim.sub',f::text,true);
begin perform public.add_custom_charge(o,gen_random_uuid(),'Descorche',5000,1,null); raise exception 'FAIL foreign'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',c::text,true);
begin perform public.add_custom_charge(o,gen_random_uuid(),'  ',5000,1,null); raise exception 'FAIL blank'; exception when others then if sqlerrm not like '%INVALID_CHARGE%' then raise; end if; end;
begin perform public.add_custom_charge(o,gen_random_uuid(),'Gratis',0,1,null); raise exception 'FAIL zero'; exception when others then if sqlerrm not like '%INVALID_CHARGE%' then raise; end if; end;
perform public.add_custom_charge(o,corkage,' Descorche ',5000,1,null);
perform public.add_custom_charge(o,corkage,'Descorche',5000,1,null);
if (select subtotal from public.orders where id=o)<>5300 or exists(select 1 from public.print_jobs where order_id=o) then raise exception 'FAIL plain charge'; end if;
report:=report||jsonb_build_array('the order waiter and the cashier add charges once, without a ticket');
perform public.add_custom_charge(o,dish,'Plato especial',8000,2,'KITCHEN');
if (select count(*) from public.print_jobs where order_id=o and destination='KITCHEN' and payload->'items'->0->>'name'='Plato especial')<>1 then raise exception 'FAIL ticket'; end if;
perform public.serve_order_item_units(dish,1,2);
perform public.cancel_order_item_units(dish,1,1,'error');
if (select subtotal from public.orders where id=o)<>13300 then raise exception 'FAIL total %',(select subtotal from public.orders where id=o); end if;
data:=public.order_print_data(o);
if (select count(*) from jsonb_array_elements(data->'items') x where x->>'name'='Plato especial' and x->>'destination'='KITCHEN')<>1 then raise exception 'FAIL print %',data; end if;
report:=report||jsonb_build_array('a kitchen charge prints a ticket and can be served and cancelled by unit');
raise exception using errcode='ZX001',message='Rollback charge tests';
exception when sqlstate 'ZX001' then null; end;
perform set_config('pos.charge_report',report::text,true);
end $test$;
select current_setting('pos.charge_report')::jsonb as passed_tests;
