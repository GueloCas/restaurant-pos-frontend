create or replace function public.update_staff_profile(p_id uuid,p_name text,p_role text,p_expected_name text,p_expected_role text)
returns void language plpgsql security invoker set search_path='' as $$
declare target public.profiles%rowtype;
begin
if private.actor_role() is distinct from 'ADMIN' then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
perform pg_advisory_xact_lock(hashtextextended(private.actor_tenant()::text || ':staff',0));
if private.actor_role() is distinct from 'ADMIN' then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
if p_name is null or length(trim(p_name)) not between 1 and 100 or p_role is null or p_role not in ('ADMIN','WAITER','CASHIER') then raise exception 'INVALID_STAFF'; end if;
select * into target from public.profiles where id=p_id and tenant_id=private.actor_tenant() for update;
if not found then raise exception 'STAFF_FORBIDDEN' using errcode='42501'; end if;
if p_id=auth.uid() and p_role <> 'ADMIN' then raise exception 'OWN_ADMIN_ROLE'; end if;
if target.full_name is not distinct from trim(p_name) and target.role=p_role then return; end if;
if target.full_name is distinct from p_expected_name or target.role is distinct from p_expected_role then raise exception 'STAFF_CHANGED'; end if;
update public.profiles set full_name=trim(p_name),role=p_role where id=p_id;
end $$;
revoke all on function public.update_staff_profile(uuid,text,text,text,text) from public,anon;
grant execute on function public.update_staff_profile(uuid,text,text,text,text) to authenticated;
