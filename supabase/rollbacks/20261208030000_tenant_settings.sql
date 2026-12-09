-- Antes de ejecutar: revertir 20261208030300_admin_day_summary, que lee esta columna.
-- Atención: se pierde la configuración guardada.
-- Para conservarla: select id, settings from public.tenants where settings <> '{}'::jsonb;
alter table public.tenants drop constraint tenants_settings_check;
alter table public.tenants drop column settings;
