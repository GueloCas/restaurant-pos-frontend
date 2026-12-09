-- Antes de ejecutar: retirar el frontend que llama a recent_activity.
-- No toca operation_events: los registros de auditoría se conservan.
drop function public.recent_activity(integer);
drop index public.operation_events_tenant_recent_idx;
