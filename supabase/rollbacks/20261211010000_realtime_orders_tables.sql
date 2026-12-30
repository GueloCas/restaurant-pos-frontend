-- Antes de ejecutar: retirar el frontend de la fase 7B (o dejarlo; sin eventos las pantallas siguen por sondeo).
-- No toca datos ni políticas.
alter publication supabase_realtime drop table only public.dining_tables;
alter publication supabase_realtime drop table only public.order_items;
