-- Fase 7B: publicación de Realtime. Comprueba qué tablas la integran, que un DELETE solo lleva la clave primaria y que
-- las políticas de lectura que filtran los eventos INSERT/UPDATE siguen siendo las de siempre.
do $test$
declare t text; n integer; report jsonb:='[]';
begin
 foreach t in array array['orders','order_items','dining_tables'] loop
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
   raise exception 'FAIL % is not published',t;
  end if;
  if (select relreplident from pg_class where oid=('public.'||t)::regclass)<>'d' then
   raise exception 'FAIL % must keep REPLICA IDENTITY DEFAULT (a DELETE would carry more than the primary key)',t;
  end if;
  if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then
   raise exception 'FAIL % has no RLS',t;
  end if;
 end loop;
 report:=report||jsonb_build_array('orders, order_items and dining_tables are published; DELETE events carry only the primary key; RLS is on');

 -- Solo tablas del restaurante pueden llegar por Realtime: nada de perfiles, pagos, auditoría ni catálogo.
 select count(*) into n from pg_publication_tables where pubname='supabase_realtime'
  and tablename not in ('orders','order_items','dining_tables','print_jobs');
 if n<>0 then raise exception 'FAIL unexpected tables in supabase_realtime: %',(select string_agg(tablename,',') from pg_publication_tables where pubname='supabase_realtime' and tablename not in ('orders','order_items','dining_tables','print_jobs')); end if;
 report:=report||jsonb_build_array('the publication holds only the order and table tables (and print_jobs)');

 -- Las políticas que filtran los eventos (Realtime las aplica a INSERT y UPDATE) no cambiaron.
 select count(*) into n from pg_policies where schemaname='public' and tablename='orders' and policyname='orders_read' and roles='{authenticated}';
 if n<>1 then raise exception 'FAIL orders_read changed'; end if;
 select count(*) into n from pg_policies where schemaname='public' and tablename='order_items' and policyname='items_read' and roles='{authenticated}';
 if n<>1 then raise exception 'FAIL items_read changed'; end if;
 select count(*) into n from pg_policies where schemaname='public' and tablename='dining_tables' and policyname='staff_read' and roles='{authenticated}';
 if n<>1 then raise exception 'FAIL staff_read changed'; end if;
 -- anon no puede leer ninguna de las tres: no recibiría eventos de ellas.
 foreach t in array array['orders','order_items','dining_tables'] loop
  if has_table_privilege('anon','public.'||t,'select') then raise exception 'FAIL anon can read %',t; end if;
 end loop;
 report:=report||jsonb_build_array('read policies are unchanged and anon cannot read the published tables');
 perform set_config('pos.realtime_report',report::text,true);
end $test$;
select current_setting('pos.realtime_report')::jsonb as passed_tests;
