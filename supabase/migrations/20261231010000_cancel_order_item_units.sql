-- Anular solo algunas unidades de una línea ya enviada. Los clientes siguen sin poder cambiar la cantidad de lo enviado:
-- esta función divide la línea (baja la original y deja las unidades anuladas en otra, con su motivo y autor).
-- Para eso guard_changes se omite SOLO cuando la marca local está puesta Y quien escribe no es un rol de cliente
-- (es decir, dentro de esta función definer). Una escritura directa siempre pasa por el guardián.
drop trigger guard_changes on public.order_items;
create trigger guard_changes before insert or delete or update on public.order_items
  for each row when (current_user in ('anon', 'authenticated') or coalesce(current_setting('pos.splitting_line', true), '') <> 'on')
  execute function private.guard_changes();
drop trigger guard_changes on public.order_item_modifiers;
create trigger guard_changes before insert or delete or update on public.order_item_modifiers
  for each row when (current_user in ('anon', 'authenticated') or coalesce(current_setting('pos.splitting_line', true), '') <> 'on')
  execute function private.guard_changes();

create function private.cancel_order_item_units(p_item_id uuid, p_units integer, p_expected_quantity integer, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare tenant uuid := private.actor_tenant(); item public.order_items; parent public.orders; removed uuid := gen_random_uuid();
begin
  if auth.uid() is null or coalesce(private.actor_role(), '') not in ('ADMIN', 'CASHIER') then
    raise exception 'Cancellation requires supervisor' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Cancellation requires reason' using errcode = '42501'; end if;
  -- Primero el pedido y después la línea, en el mismo orden que el envío y el cobro.
  select o.* into parent from public.orders o join public.order_items i on i.order_id = o.id and i.tenant_id = o.tenant_id
    where i.id = p_item_id and o.tenant_id = tenant for update of o;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if parent.status <> 'OPEN' then raise exception 'ORDER_NOT_OPEN'; end if;
  select * into item from public.order_items where id = p_item_id and tenant_id = tenant for update;
  -- La cantidad esperada evita que un reintento anule dos veces.
  if item.cancelled_at is not null or item.status = 'PENDING' or item.quantity is distinct from p_expected_quantity then
    raise exception 'LINE_CHANGED';
  end if;
  if p_units is null or p_units < 1 or p_units > item.quantity then raise exception 'INVALID_UNITS'; end if;

  if p_units = item.quantity then
    update public.order_items set cancellation_reason = btrim(p_reason), cancelled_at = now(), cancelled_by = auth.uid() where id = item.id;
    return;
  end if;

  perform set_config('pos.splitting_line', 'on', true);
  update public.order_items set quantity = item.quantity - p_units where id = item.id;
  insert into public.order_items (id, tenant_id, order_id, product_id, quantity, unit_price, notes, status, created_at, cancellation_reason, cancelled_at, cancelled_by)
  values (removed, item.tenant_id, item.order_id, item.product_id, p_units, item.unit_price, item.notes, item.status, item.created_at, btrim(p_reason), now(), auth.uid());
  insert into public.order_item_modifiers (tenant_id, order_item_id, modifier_id, name, extra_price)
  select tenant_id, removed, modifier_id, name, extra_price from public.order_item_modifiers where order_item_id = item.id;
  perform set_config('pos.splitting_line', '', true);
end
$$;

revoke all on function private.cancel_order_item_units(uuid, integer, integer, text) from public, anon;
grant execute on function private.cancel_order_item_units(uuid, integer, integer, text) to authenticated;

create function public.cancel_order_item_units(p_item_id uuid, p_units integer, p_expected_quantity integer, p_reason text)
returns void
language sql
set search_path = ''
as $$ select private.cancel_order_item_units(p_item_id, p_units, p_expected_quantity, p_reason) $$;

revoke all on function public.cancel_order_item_units(uuid, integer, integer, text) from public, anon;
grant execute on function public.cancel_order_item_units(uuid, integer, integer, text) to authenticated, service_role;
