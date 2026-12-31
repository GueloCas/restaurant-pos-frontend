-- Caja imprime las comandas de cocina y barra desde el navegador y las marca como impresas. authenticated no puede
-- actualizar print_jobs, así que el único cambio permitido es este, por RPC: admin y cajero activos de su restaurante.
create function private.mark_print_job_printed(p_job_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(private.actor_role(), '') not in ('ADMIN', 'CASHIER') then
    raise exception 'PRINT_FORBIDDEN' using errcode = '42501';
  end if;
  update public.print_jobs set status = 'PRINTED'
  where id = p_job_id and tenant_id = private.actor_tenant() and destination in ('KITCHEN', 'BAR');
  if not found then raise exception 'PRINT_FORBIDDEN' using errcode = '42501'; end if;
end
$$;

revoke all on function private.mark_print_job_printed(uuid) from public, anon;
grant execute on function private.mark_print_job_printed(uuid) to authenticated;

create function public.mark_print_job_printed(p_job_id uuid)
returns void
language sql
set search_path = ''
as $$ select private.mark_print_job_printed(p_job_id) $$;

revoke all on function public.mark_print_job_printed(uuid) from public, anon;
grant execute on function public.mark_print_job_printed(uuid) to authenticated, service_role;
