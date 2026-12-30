-- Fase 7B: las pantallas se enteran de los cambios por Realtime. El evento es solo una señal: la app vuelve a pedir
-- la consulta de siempre, así que no se agrega ninguna política ni se cambia ninguna existente.
-- `orders` ya estaba en la publicación (baseline). Se agregan las otras dos tablas que mueven los tableros.
-- Las tres conservan REPLICA IDENTITY DEFAULT: un DELETE solo lleva la clave primaria (no el pedido ni la mesa).
alter publication supabase_realtime add table only public.order_items;
alter publication supabase_realtime add table only public.dining_tables;
