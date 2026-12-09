-- Antes de ejecutar: revertir 20261208030200_open_orders_board y 20261208030400_recent_activity,
-- que usan staff_directory, y retirar el frontend que la llama.
drop function public.staff_directory();
drop function private.staff_directory();
