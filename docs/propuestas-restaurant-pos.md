# restaurant-pos: soluciones propuestas

Nada de esto está aplicado ni ejecutado. Cada punto es una migración independiente.

## 1. Impedir saltarse el envío a cocina

Un trigger nuevo, sin tocar `guard_changes`. Dentro de `private.dispatch_order` (SECURITY DEFINER, dueño `postgres`) `current_user` es `postgres`; en un `update` directo desde la app es `authenticated`.

```sql
create function private.guard_item_dispatch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'PENDING' and new.status = 'SENT'
     and current_user in ('anon', 'authenticated') then
    raise exception 'USE_SEND_ORDER_ITEMS' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function private.guard_item_dispatch() from public;

create trigger guard_item_dispatch
before update of status on public.order_items
for each row execute function private.guard_item_dispatch();
```

**Impacto:** si la app marca ítems como `SENT` con un `update`, dejará de funcionar. Debe usar `send_order_items`. `SENT` → `SERVED` no cambia.

**Pruebas:** el `update` directo falla; `send_order_items` funciona y crea el `print_job`.

## 2. Desactivar empleados sin borrarlos

```sql
alter table public.profiles add column is_active boolean not null default true;

-- Un usuario inactivo deja de tener restaurante y rol (RLS), y no puede operar la caja.
do $do$
declare r record; def text;
begin
  for r in select * from (values
    ('private.actor_tenant()', 'where id = (select auth.uid())', 'where id = (select auth.uid()) and is_active'),
    ('private.actor_role()',   'where id = (select auth.uid())', 'where id = (select auth.uid()) and is_active'),
    ('private.open_cash_shift(uuid,numeric)', 'where id=auth.uid();', 'where id=auth.uid() and is_active;'),
    ('private.close_cash_shift(uuid,numeric,numeric,text)', 'where id=auth.uid();', 'where id=auth.uid() and is_active;'),
    ('private.record_cash_movement(uuid,uuid,text,numeric,text,numeric)', 'where id=auth.uid();', 'where id=auth.uid() and is_active;')
  ) as t(fn, old_text, new_text)
  loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if position(r.old_text in def) = 0 then
      raise exception 'Texto no encontrado en %', r.fn;
    end if;
    execute replace(def, r.old_text, r.new_text);
  end loop;
end $do$;

-- Nadie puede desactivarse a sí mismo.
create function private.guard_self_deactivation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.id = auth.uid() and not new.is_active then
    raise exception 'OWN_ACCOUNT' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function private.guard_self_deactivation() from public;

create trigger guard_self_deactivation
before update of is_active on public.profiles
for each row execute function private.guard_self_deactivation();

create function public.set_staff_active(p_id uuid, p_active boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if private.actor_role() is distinct from 'ADMIN' then
    raise exception 'STAFF_FORBIDDEN' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text || ':staff', 0));
  if private.actor_role() is distinct from 'ADMIN' or p_active is null then
    raise exception 'STAFF_FORBIDDEN' using errcode = '42501';
  end if;
  update public.profiles set is_active = p_active
  where id = p_id and tenant_id = private.actor_tenant();
  if not found then
    raise exception 'STAFF_FORBIDDEN' using errcode = '42501';
  end if;
end $$;

revoke all on function public.set_staff_active(uuid, boolean) from public, anon;
grant execute on function public.set_staff_active(uuid, boolean) to authenticated;
```

**También hay que cambiar la Edge Function `invite-employee`**, porque lee `profiles` con la clave de servicio y un administrador desactivado todavía podría invitar:

```ts
.select("role,tenant_id,is_active")
// ...
if (actorError || actor?.role !== "ADMIN" || !actor.is_active) return reply(403, "FORBIDDEN");
```

**En la app:** botón activar/desactivar, y un mensaje para el usuario inactivo (ya no podrá leer ni su propio perfil).

**Pruebas:** un usuario inactivo no lee datos, no abre caja y no envía pedidos; al reactivarlo vuelve a funcionar.

## 3. Quitar las claves foráneas duplicadas

Se deja una sola clave por relación: compuesta con `tenant_id`, con el nombre de la antigua simple (`..._fkey`) y la misma regla de borrado.

```sql
do $do$
declare r record;
begin
  for r in select * from (values
    ('modifiers','group_id','modifier_groups','modifiers_group_id','cascade'),
    ('order_item_modifiers','modifier_id','modifiers','order_item_modifiers_modifier_id','restrict'),
    ('order_item_modifiers','order_item_id','order_items','order_item_modifiers_order_item_id','cascade'),
    ('order_items','order_id','orders','order_items_order_id','cascade'),
    ('order_items','product_id','products','order_items_product_id','restrict'),
    ('orders','table_id','dining_tables','orders_table_id','restrict'),
    ('orders','waiter_id','profiles','orders_waiter_id','set null (waiter_id)'),
    ('payments','order_id','orders','payments_order_id','cascade'),
    ('product_modifier_groups','modifier_group_id','modifier_groups','product_modifier_groups_modifier_group_id','cascade'),
    ('product_modifier_groups','product_id','products','product_modifier_groups_product_id','cascade'),
    ('products','category_id','categories','products_category_id','restrict')
  ) as t(tbl, col, target, base, on_del)
  loop
    execute format('alter table public.%I drop constraint %I, drop constraint %I',
      r.tbl, r.base || '_fkey', r.base || '_tenant_fk');
    execute format('alter table public.%I add constraint %I foreign key (tenant_id, %I) references public.%I (tenant_id, id) on delete %s',
      r.tbl, r.base || '_fkey', r.col, r.target, r.on_del);
  end loop;
end $do$;

notify pgrst, 'reload schema';
```

**Impacto:** hay que revisar en la app las consultas anidadas.
- Las que usan `!..._tenant_fk` dejarán de funcionar.
- Las que usan el nombre de columna como pista (por ejemplo `!waiter_id`) pueden dejar de funcionar, porque la clave pasa a tener dos columnas.
- Las que usan `!..._fkey` deberían seguir igual.

## 4. `print_jobs` (corrección de mi informe anterior)

Dije que la política `print_request` no tenía efecto. **Era un error:** `authenticated` sí tiene `INSERT`, concedido por columnas (`tenant_id`, `destination`, `payload`, `status`), y yo solo había mirado los permisos de tabla.

El punto real: el personal puede insertar trabajos de impresión con cualquier contenido, sin pedido asociado (un mesero solo hacia cocina o bar). Por ejemplo, una comanda falsa.

**Solo si la app no inserta directamente en `print_jobs`:**

```sql
revoke insert (tenant_id, destination, payload, status) on public.print_jobs from authenticated;
drop policy print_request on public.print_jobs;
```

`send_order_items` seguiría funcionando. Si la app sí inserta (por ejemplo, para imprimir boletas), conviene dejarlo así o reemplazarlo por una función que arme el contenido en el servidor.

## Antes de aplicar

1. Revisar en el código de la app: `update` de `order_items`, consultas anidadas e `insert` en `print_jobs`.
2. Probar primero en un entorno local o una rama de Supabase (la rama puede tener costo).
3. Orden sugerido: 1, 2, 4 y por último 3, que es el que más puede afectar a la app.
