-- Fase 2 (decisión D5): configuración del restaurante.
-- Por ahora solo tiene stale_order_hours: horas para considerar "olvidado" un pedido abierto
-- (si falta, 4). La política tenants_update ya limita el cambio al ADMIN de ese restaurante.
alter table public.tenants add column settings jsonb not null default '{}'::jsonb;

-- El CASE evita convertir a número un valor que no lo es.
alter table public.tenants add constraint tenants_settings_check check (
  case
    when jsonb_typeof(settings) <> 'object' then false
    when not settings ? 'stale_order_hours' then true
    when jsonb_typeof(settings -> 'stale_order_hours') <> 'number' then false
    else (settings ->> 'stale_order_hours')::numeric between 1 and 168
      and (settings ->> 'stale_order_hours')::numeric = trunc((settings ->> 'stale_order_hours')::numeric)
  end
);
