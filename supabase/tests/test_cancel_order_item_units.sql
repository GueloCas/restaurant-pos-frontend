-- Anular unidades de una línea enviada: divide la línea, baja el total y no abre ningún atajo a las escrituras directas.
do $test$
declare t uuid:=gen_random_uuid(); ft uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); tab uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); grp uuid:=gen_random_uuid(); extra uuid:=gen_random_uuid(); line uuid:=gen_random_uuid(); o uuid; n numeric; report jsonb:='[]';
begin
begin
insert into auth.users(id,aud,role,email) select x,'authenticated','authenticated',x::text||'@test.invalid' from unnest(array[c,w,f]) x;
insert into public.tenants(id,name,slug) values(t,'Units test',t::text),(ft,'Foreign units test',ft::text);
insert into public.profiles(id,tenant_id,full_name,role) values(c,t,'Cashier','CASHIER'),(w,t,'Waiter','WAITER'),(f,ft,'Foreign admin','ADMIN');
insert into public.dining_tables(id,tenant_id,table_number) values(tab,t,'1');
insert into public.categories(id,tenant_id,name,print_destination) values(cat,t,'Bar','BAR');
insert into public.products(id,tenant_id,category_id,name,price) values(p,t,cat,'Juice',100);
insert into public.modifier_groups(id,tenant_id,name,min_selections,max_selections) values(grp,t,'Extras',0,1);
insert into public.modifiers(id,tenant_id,group_id,name,extra_price) values(extra,t,grp,'Ice',10);
insert into public.product_modifier_groups(tenant_id,product_id,modifier_group_id) values(t,p,grp);
execute 'set local role authenticated';
perform set_config('request.jwt.claim.sub',w::text,true);
o:=public.open_table_order(tab);
perform public.add_order_item(o,p,3,'',array[extra],line);
begin perform public.cancel_order_item_units(line,1,3,'No autorizado'); raise exception 'FAIL waiter'; exception when insufficient_privilege then null; end;
perform public.send_order_items(o,gen_random_uuid(),array[line]);
perform set_config('request.jwt.claim.sub',f::text,true);
begin perform public.cancel_order_item_units(line,1,3,'Ajeno'); raise exception 'FAIL foreign'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',c::text,true);
perform public.cancel_order_item_units(line,1,3,'Se marcó de más');
if (select quantity from public.order_items where id=line)<>2 then raise exception 'FAIL remaining'; end if;
if (select count(*) from public.order_items where order_id=o and cancelled_at is not null and quantity=1 and status='SENT' and cancelled_by=c)<>1 then raise exception 'FAIL cancelled part'; end if;
if (select count(*) from public.order_item_modifiers m join public.order_items i on i.id=m.order_item_id where i.order_id=o)<>2 then raise exception 'FAIL extras copied'; end if;
select subtotal into n from public.orders where id=o;
if n<>220 then raise exception 'FAIL subtotal %',n; end if;
report:=report||jsonb_build_array('cashier cancels one of three units: line split, extras kept and total recalculated');

begin perform public.cancel_order_item_units(line,1,3,'Reintento'); raise exception 'FAIL retry'; exception when others then if sqlerrm not like '%LINE_CHANGED%' then raise; end if; end;
begin perform public.cancel_order_item_units(line,3,2,'De más'); raise exception 'FAIL too many'; exception when others then if sqlerrm not like '%INVALID_UNITS%' then raise; end if; end;
report:=report||jsonb_build_array('a retry and excess units are rejected');

-- La marca no sirve desde fuera: una escritura directa sigue protegida.
perform set_config('pos.splitting_line','on',true);
begin update public.order_items set quantity=1 where id=line; raise exception 'FAIL direct quantity change'; exception when insufficient_privilege then null; end;
perform set_config('pos.splitting_line','',true);
report:=report||jsonb_build_array('direct writes stay guarded even with the flag set');

perform public.cancel_order_item_units(line,2,2,'Todo');
if (select subtotal from public.orders where id=o)<>0 then raise exception 'FAIL full cancel'; end if;
report:=report||jsonb_build_array('cancelling every unit cancels the line');
raise exception using errcode='ZX001',message='Rollback units tests';
exception when sqlstate 'ZX001' then null; end;
perform set_config('pos.units_report',report::text,true);
end $test$;
select current_setting('pos.units_report')::jsonb as passed_tests;
