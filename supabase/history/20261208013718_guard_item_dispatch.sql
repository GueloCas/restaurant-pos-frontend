-- PENDING -> SENT solo mediante send_order_items.
-- Dentro de private.dispatch_order (security definer, dueño postgres) current_user es postgres;
-- en un update directo desde la API es anon o authenticated.
create function private.guard_item_dispatch() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.status='PENDING' and new.status='SENT' and current_user in ('anon','authenticated') then
  raise exception 'USE_SEND_ORDER_ITEMS' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.guard_item_dispatch() from public;

create trigger guard_item_dispatch
before update of status on public.order_items
for each row execute function private.guard_item_dispatch();
