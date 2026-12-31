-- Servir de a una unidad divide la línea; el tablero cuenta unidades, así que dividir no parece un envío nuevo.
do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); tab uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); line uuid:=gen_random_uuid(); o uuid; board record; report jsonb:='[]';
begin
begin
insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[w,w2,f]) x;
insert into public.tenants(id,name,slug) values(t,'Serve test',t::text),(ft,'Foreign serve test',ft::text);
insert into public.profiles(id,tenant_id,full_name,role) values(w,t,'Waiter','WAITER'),(w2,t,'Other','WAITER'),(f,ft,'Foreign admin','ADMIN');
insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1');
insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Kitchen','KITCHEN');
insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Burger',100);
execute 'set local role authenticated';
perform set_config('request.jwt.claim.sub',w::text,true);
o:=public.open_table_order(tab);
perform public.add_order_item(o,p,3,'','{}',line);
begin perform public.serve_order_item_units(line,1,3); raise exception 'FAIL pending served'; exception when others then if sqlerrm not like '%LINE_CHANGED%' then raise; end if; end;
perform public.send_order_items(o,gen_random_uuid(),array[line]);
perform set_config('request.jwt.claim.sub',w2::text,true);
begin perform public.serve_order_item_units(line,1,3); raise exception 'FAIL other waiter'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',f::text,true);
begin perform public.serve_order_item_units(line,1,3); raise exception 'FAIL foreign'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',w::text,true);
perform public.serve_order_item_units(line,1,3);
if (select quantity from public.order_items where id=line and status='SENT')<>2 then raise exception 'FAIL remaining'; end if;
if (select count(*) from public.order_items where split_from=line and status='SERVED' and quantity=1)<>1 then raise exception 'FAIL served part'; end if;
select * into board from public.open_orders_board() where order_id=o;
if board.items_sent<>2 or board.items_served<>1 or board.subtotal<>300 then raise exception 'FAIL units %',to_jsonb(board); end if;
report:=report||jsonb_build_array('the order waiter serves one of three units; the board counts units and the total is unchanged');
begin perform public.serve_order_item_units(line,1,3); raise exception 'FAIL retry'; exception when others then if sqlerrm not like '%LINE_CHANGED%' then raise; end if; end;
perform public.serve_order_item_units(line,2,2);
if exists(select 1 from public.order_items where order_id=o and status<>'SERVED') then raise exception 'FAIL all served'; end if;
report:=report||jsonb_build_array('a retry is rejected and the rest can be served at once');
raise exception using errcode='ZX001',message='Rollback serve tests';
exception when sqlstate 'ZX001' then null; end;
perform set_config('pos.serve_report',report::text,true);
end $test$;
select current_setting('pos.serve_report')::jsonb as passed_tests;
