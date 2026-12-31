-- Solo se puede volver atrás si no hay cargos manuales (product_id vuelve a ser obligatorio). Las columnas y la
-- función se quitan aquí; las funciones que las leen se reaplican desde sus migraciones anteriores.
drop function public.add_custom_charge(uuid, uuid, text, integer, integer, text);
drop function private.add_custom_charge(uuid, uuid, text, integer, integer, text);
alter table public.order_items
  drop constraint order_items_product_or_custom_check,
  drop constraint order_items_custom_destination_check,
  drop constraint order_items_custom_name_check,
  drop column custom_destination,
  drop column custom_name,
  alter column product_id set not null;
