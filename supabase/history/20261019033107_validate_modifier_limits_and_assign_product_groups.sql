alter table public.modifier_groups add constraint modifier_group_selection_limits check(min_selections>=0 and max_selections>=1 and max_selections>=min_selections);
alter table public.modifiers add constraint modifier_nonnegative_price check(extra_price>=0 and extra_price::text not in ('NaN','Infinity','-Infinity'));
create function public.set_product_modifier_groups(p_product_id uuid,p_group_ids uuid[],p_expected_group_ids uuid[]) returns uuid
language plpgsql security invoker set search_path='' as $f$
declare tenant uuid:=private.actor_tenant(); current_ids uuid[]; desired uuid[]; expected uuid[];
begin
 if auth.uid() is null or tenant is null or coalesce(private.actor_role(),'')<>'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
 if p_group_ids is null or p_expected_group_ids is null or array_position(p_group_ids,null) is not null or cardinality(p_group_ids)>100 then raise exception 'INVALID_GROUPS'; end if;
 perform 1 from public.products where id=p_product_id and tenant_id=tenant for update;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 select coalesce(array_agg(id order by id),'{}'::uuid[]) into desired from unnest(p_group_ids) id;
 select coalesce(array_agg(id order by id),'{}'::uuid[]) into expected from unnest(p_expected_group_ids) id;
 if cardinality(desired)<>(select count(distinct id) from unnest(desired) id) then raise exception 'INVALID_GROUPS'; end if;
 select coalesce(array_agg(modifier_group_id order by modifier_group_id),'{}'::uuid[]) into current_ids from public.product_modifier_groups where product_id=p_product_id and tenant_id=tenant;
 if current_ids=desired then return p_product_id; end if;
 if current_ids<>expected then raise exception 'CATALOG_CHANGED'; end if;
 if (select count(*) from public.modifier_groups where tenant_id=tenant and id=any(desired))<>cardinality(desired) then raise exception 'INVALID_GROUPS'; end if;
 if exists(select 1 from public.modifier_groups g where g.id=any(desired) and g.tenant_id=tenant and g.min_selections>(select count(*) from public.modifiers m where m.group_id=g.id and m.tenant_id=tenant and m.is_available is true)) then raise exception 'INSUFFICIENT_OPTIONS'; end if;
 delete from public.product_modifier_groups where product_id=p_product_id and tenant_id=tenant and not(modifier_group_id=any(desired));
 insert into public.product_modifier_groups(tenant_id,product_id,modifier_group_id,sort_order)
 select tenant,p_product_id,id,position::integer from unnest(p_group_ids) with ordinality as selected(id,position)
 on conflict(product_id,modifier_group_id) do update set sort_order=excluded.sort_order;
 return p_product_id;
end $f$;
revoke all on function public.set_product_modifier_groups(uuid,uuid[],uuid[]) from public,anon;
grant execute on function public.set_product_modifier_groups(uuid,uuid[],uuid[]) to authenticated;
