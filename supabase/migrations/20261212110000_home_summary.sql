-- Inicio: everything the home page shows for one church, in one call (only what the person may read).
create or replace function public.home_summary(p_church uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_today date := current_date;
begin
  if not private.can_read_org(p_church) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'birthdays', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'date', next_bd, 'age', extract(year from age(next_bd, birth_date))::int) order by next_bd)
      from (select pe.id, pe.first_name || ' ' || pe.last_name as name, pe.birth_date,
                   case when this_year < v_today then (this_year + interval '1 year')::date else this_year end as next_bd
            from public.people pe
            cross join lateral (select make_date(extract(year from v_today)::int, extract(month from pe.birth_date)::int,
                                  least(extract(day from pe.birth_date)::int, case when extract(month from pe.birth_date) = 2 then 28 else 31 end)) as this_year) y
            where pe.church_id = p_church and pe.status = 'active' and pe.birth_date is not null) b
      where next_bd between v_today and v_today + 7), '[]'),
    'new_members', (select count(*) from public.people where church_id = p_church and status = 'active' and coalesce(joined_date, created_at::date) >= date_trunc('month', v_today)),
    'missing', jsonb_build_object(
      'birth', (select count(*) from public.people where church_id = p_church and status = 'active' and birth_date is null),
      'phone', (select count(*) from public.people pe where church_id = p_church and status = 'active' and phone is null
                  and (birth_date is null or birth_date <= v_today - interval '18 years')),
      'society', (select count(*) from public.people pe where church_id = p_church and status = 'active'
                  and not exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = pe.id and o.kind = 'society'))),
    'recent', coalesce((select jsonb_agg(h) from (select at, who, action, entity, what, reason from public.history(p_church, null, null, 6)) h), '[]'));
end $$;
revoke execute on function public.home_summary(uuid) from public, anon;
grant execute on function public.home_summary(uuid) to authenticated;
