drop function if exists public.org_tree();
create function public.org_tree()
returns table(id uuid, kind org_kind, name text, parent_id uuid, subtype text, country_code text, address text, city text, state text, phone text, contact_email text,
              service_times text, is_public boolean, managed boolean, readable boolean, age_min int, age_max int, sex_rule text)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.kind, o.name, o.parent_id, o.subtype, o.country_code, o.address, o.city, o.state, o.phone,
         o.contact_email, o.service_times, o.is_public, private.can_manage(o.id), private.can_read_org(o.id), o.age_min, o.age_max, o.sex_rule
  from public.organizations o where o.active and private.has_any_position()
  order by o.kind, o.name
$$;
revoke execute on function public.org_tree() from public, anon;
grant execute on function public.org_tree() to authenticated;
