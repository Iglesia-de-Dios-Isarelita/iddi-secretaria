create or replace function public.app_context() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', auth.jwt() ->> 'email',
    'is_master', private.is_master(),
    'reads_feedback', private.reads_feedback(),
    'prefs', (select jsonb_build_object('language', language, 'appearance', appearance, 'accent', accent) from public.user_preferences where user_id = auth.uid()),
    'person', (select jsonb_build_object('id', id, 'first_name', first_name, 'last_name', last_name, 'sex', sex, 'church_id', church_id, 'preaches', preaches)
               from public.people where id = private.my_person()),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'custom_title', p.custom_title,
                      'organization_id', o.id, 'kind', o.kind, 'org_name', o.name, 'parent_id', o.parent_id) order by o.kind)
                    from public.positions p join public.organizations o on o.id = p.organization_id
                    where p.person_id = private.my_person() and p.end_date is null), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(jsonb_build_object('app', a.app, 'role', a.role, 'organization_id', a.organization_id, 'org_name', o.name))
                    from public.app_access a join public.organizations o on o.id = a.organization_id
                    where a.person_id = private.my_person() and a.ended_at is null), '[]'::jsonb),
    'manages_access', private.is_master() or exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                    and p.title in ('encargado','suplente','secretario') and exists (select 1 from public.organizations o where o.id = p.organization_id and o.kind in ('international','national','zone','church'))),
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'read_orgs', coalesce((select jsonb_agg(r) from (select distinct r from private.read_orgs() r) x), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb),
    'my_preaching', (select count(*) from public.preaching_assignments a where a.preacher_person = private.my_person() and a.service_date >= current_date and a.status in ('pendiente','confirmado')),
    'notices_unread', (select count(*) from public.person_notices n where n.person_id = private.my_person() and n.read_at is null))
$$;
