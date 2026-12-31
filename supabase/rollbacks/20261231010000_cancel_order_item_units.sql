drop function public.cancel_order_item_units(uuid, integer, integer, text);
drop function private.cancel_order_item_units(uuid, integer, integer, text);
drop trigger guard_changes on public.order_items;
create trigger guard_changes before insert or delete or update on public.order_items for each row execute function private.guard_changes();
drop trigger guard_changes on public.order_item_modifiers;
create trigger guard_changes before insert or delete or update on public.order_item_modifiers for each row execute function private.guard_changes();
