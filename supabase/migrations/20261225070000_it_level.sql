-- Soporte IT for Secretaría, mirroring Finance (IT local, IT de zona, IT nacional), and the zone level per country.
--
-- IT is an access, not a church position: app_access role 'it' at a church, a zone or a country. Like Finance's IT it
-- helps set things up and never sees the records: no members, services, minutes, follow-ups, obreros or reports.
-- What IT may do, by level (same as Finance's invite rules):
--   IT nacional: name the people in charge of zones and churches of its country (and their societies), give Ayudante
--                and Solo lectura access there, give IT de zona and IT local, add zones and churches.
--   IT de zona:  the same for the churches of its zone (no IT access).
--   IT local:    name the officers of its church's societies and departments; add societies and departments.
-- Every IT change leaves a notice for that place and for the national level, as in Finance.
--
-- Countries without zone officers (Finance: countries.zone_level = false; here organizations.zone_officers = false):
-- El Salvador. Nobody is named or given access at a zone there (IT nacional and IT local only).

-- 1. countries without zone officers: uses the Obreros chat's organizations.zone_officers / private.no_zone_officers()
-- (migration 20261225060000). A zone there is only a group of churches: no positions, no access, no IT de zona.
create or replace function private.has_zones(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not private.no_zone_officers(p_org)
$$;

-- 2. IT access --------------------------------------------------------------------------------------------------
alter table public.app_access drop constraint if exists app_access_role_check;
alter table public.app_access add constraint app_access_role_check check (role = any (array['ayudante','lectura','usuario','it']));

create or replace function private.it_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select a.organization_id from public.app_access a
  where private.church_domain() and a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria' and a.role = 'it'
$$;
-- the kind of the highest place where this person is IT ('national', 'zone', 'church') or null
create or replace function private.my_it_kind() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select o.kind::text from private.it_orgs() i join public.organizations o on o.id = i
  order by case o.kind when 'national' then 1 when 'zone' then 2 else 3 end limit 1
$$;
-- this place is inside one of this person's IT places
create or replace function private.it_covers(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from private.it_orgs() i where i in (select private.ancestors(p_org)))
$$;
-- IT may set up this place: below the IT place (not the IT place's own level, as in Finance), by kind
create or replace function private.it_may(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from private.it_orgs() i join public.organizations top on top.id = i join public.organizations o on o.id = p_org
    where i in (select private.ancestors(p_org)) and (
         (top.kind = 'national' and o.kind in ('zone','church','society','department') and (o.kind <> 'zone' or private.has_zones(p_org)))
      or (top.kind = 'zone' and o.kind in ('church','society','department'))
      or (top.kind = 'church' and o.kind in ('society','department'))))
$$;
-- officers who manage access at a place: Encargado, Suplente or Secretario there or above (not IT)
create or replace function private.admin_access(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (
    select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
      and p.title in ('encargado','suplente','secretario') and p.organization_id in (select private.ancestors(p_org)))
$$;
-- an IT change leaves a notice for that place and for the national level, as in Finance
create or replace function private.it_notice(p_org uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid; v_nat uuid;
begin
  if private.admin_access(p_org) then return; end if; -- an officer acting, not IT
  select case when o.kind in ('society','department') then o.parent_id else o.id end into v_church from public.organizations o where o.id = p_org;
  v_nat := private.org_up(p_org, 'national');
  perform private.notify_org(v_church, p_title, p_body || ' · Soporte IT: ' || coalesce(private.pname(private.my_person()), ''), '#/ajustes/accesos');
  if v_nat is distinct from v_church then
    perform private.notify_org(v_nat, p_title, p_body || ' · Soporte IT: ' || coalesce(private.pname(private.my_person()), ''), '#/ajustes/accesos');
  end if;
end $$;

-- IT is not a position: it does not open the records (members, circulars, library, Congregación admin, …)
create or replace function private.has_any_position() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or (private.church_domain() and (
       exists (select 1 from public.positions where person_id = private.my_person() and end_date is null)
    or exists (select 1 from public.app_access where person_id = private.my_person() and ended_at is null and app = 'secretaria' and role <> 'it')))
$$;
create or replace function private.my_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.organization_id from public.positions p where private.church_domain() and p.person_id = private.my_person() and p.end_date is null
  union
  select a.organization_id from public.app_access a where private.church_domain() and a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria' and a.role <> 'it'
  union
  select r from private.read_orgs() r
$$;

-- Accesos: officers, and IT for its places
create or replace function private.can_admin_access(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.admin_access(p_org) or private.it_covers(p_org)
$$;

create or replace function public.access_grant(p_person uuid, p_app text, p_org uuid, p_role text, p_note text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_church uuid; v_kind public.org_kind; v_it text := private.my_it_kind(); v_officer boolean := private.admin_access(p_org);
begin
  select kind into v_kind from public.organizations where id = p_org and active;
  if v_kind is null then raise exception 'Choose where'; end if;
  if p_app not in ('secretaria','obreros','congregacion') or p_role not in ('ayudante','lectura','usuario','it') then raise exception 'Choose the app and the kind of access'; end if;
  if p_app = 'secretaria' and p_role = 'usuario' then raise exception 'Choose the kind of access'; end if;
  if p_app <> 'secretaria' and p_role <> 'usuario' then p_role := 'usuario'; end if;
  if p_role = 'it' and v_kind not in ('national','zone','church') then raise exception 'IT is given for a church, a zone or a country'; end if;
  if v_kind = 'zone' and not private.has_zones(p_org) then raise exception 'This country has no zone officers'; end if;
  -- who may give it: an officer of that place or above; or IT, as in Finance (IT nacional: below its country, IT
  -- included; IT de zona: its churches, without IT; IT local: nothing at church level)
  if not (v_officer or (private.it_covers(p_org) and private.it_may(p_org) and v_kind in ('zone','church')
                         and (p_role <> 'it' or v_it = 'national') and v_it in ('national','zone'))) then
    raise exception 'Not allowed';
  end if;
  select church_id into v_church from public.people where id = p_person and status = 'active';
  if v_church is null then raise exception 'Choose an active person'; end if;
  if not (private.can_read_person(p_person) or private.is_master() or private.it_covers(v_church)) then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.people where id = p_person and email is not null) then raise exception 'This person needs a church email first'; end if;
  insert into public.app_access(person_id, app, organization_id, role, note, granted_by)
  values (p_person, p_app, p_org, p_role, nullif(btrim(p_note), ''), auth.uid()) returning id into v_id;
  perform private.audit('grant', 'access', v_id, jsonb_build_object('organization_id', p_org, 'person', p_person, 'app', p_app, 'role', p_role, 'reason', p_note));
  perform private.it_notice(p_org, 'Acceso dado', private.pname(p_person) || ' · ' || p_app || ' · ' || p_role);
  return v_id;
exception when unique_violation then raise exception 'This person already has that access';
end $$;

create or replace function public.access_end(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.app_access; v_kind public.org_kind; v_it text := private.my_it_kind();
begin
  select * into v from public.app_access where id = p_id and ended_at is null;
  if not found then raise exception 'Not allowed'; end if;
  select kind into v_kind from public.organizations where id = v.organization_id;
  if not (private.admin_access(v.organization_id) or (private.it_covers(v.organization_id) and private.it_may(v.organization_id)
          and v_kind in ('zone','church') and (v.role <> 'it' or v_it = 'national') and v_it in ('national','zone'))) then
    raise exception 'Not allowed';
  end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.app_access set ended_at = now(), end_reason = btrim(p_reason) where id = p_id;
  perform private.audit('revoke', 'access', p_id, jsonb_build_object('organization_id', v.organization_id, 'person', v.person_id, 'app', v.app, 'reason', p_reason));
  perform private.it_notice(v.organization_id, 'Acceso quitado', private.pname(v.person_id) || ' · ' || v.app || ' · ' || v.role || ' · ' || btrim(p_reason));
end $$;

-- Naming people in charge: officers as before, plus IT below its place (Finance lets IT name the tesorero for now)
create or replace function private.can_appoint(p_org uuid, p_title public.position_title) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_org public.organizations;
begin
  if private.is_master() then return true; end if;
  if private.it_may(p_org) then return true; end if;
  select * into v_org from public.organizations where id = p_org;
  if v_org.kind = 'church' then
    if p_title in ('encargado','suplente') then return private.has_power_above(p_org); end if;
    return private.leads_church(p_org) or private.has_power_above(p_org);
  elsif v_org.kind in ('society','department') then
    return private.leads_church(v_org.parent_id) or private.has_power_above(v_org.parent_id)
      or (p_title not in ('encargado','lider') and private.leads_society(p_org));
  else
    return private.has_power_above(p_org);
  end if;
end $$;

create or replace function public.position_assign(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_person uuid := (p ->> 'person_id')::uuid; v_org uuid := (p ->> 'organization_id')::uuid;
        v_title public.position_title := (p ->> 'title')::public.position_title; v_id uuid; v_kind public.org_kind; v_name text; v_nat uuid;
begin
  select kind into v_kind from public.organizations where id = v_org and active;
  if not found then raise exception 'Choose where'; end if;
  if v_kind = 'zone' and not private.has_zones(v_org) then raise exception 'This country has no zone officers'; end if;
  if not exists (select 1 from public.people where id = v_person and status = 'active') then raise exception 'Choose an active person'; end if;
  if v_title = 'suplente' and v_kind <> 'church' then raise exception 'A Suplente is named only for a church'; end if;
  if v_title = 'tesorero' and v_kind in ('society','department') then raise exception 'Not for a society'; end if;
  if v_title = 'lider' and v_kind not in ('society','department') then raise exception 'A Líder is named for a society or department'; end if;
  if not private.can_appoint(v_org, v_title) then raise exception 'Not allowed'; end if;
  -- IT only names people it can reach (its own places)
  if not private.admin_access(v_org) and private.it_may(v_org)
     and not exists (select 1 from public.people x where x.id = v_person and private.it_covers(x.church_id)) then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.positions where person_id = v_person and organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro') then
    raise exception 'That person already holds this position';
  end if;
  update public.positions set end_date = current_date, end_reason = 'Replaced'
  where organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro';
  insert into public.positions(person_id, organization_id, title, custom_title, contact_email, is_public, appointed_by)
  values (v_person, v_org, v_title, nullif(btrim(p ->> 'custom_title'), ''), nullif(lower(p ->> 'contact_email'), ''),
          coalesce((p ->> 'is_public')::boolean, false), auth.uid())
  returning id into v_id;
  select first_name || ' ' || last_name into v_name from public.people where id = v_person;
  if v_kind = 'church' and v_title = 'encargado' then
    select a into v_nat from private.ancestors(v_org) a join public.organizations o on o.id = a where o.kind = 'national' limit 1;
    if v_nat is not null then
      insert into public.notifications(organization_id, title, body)
      values (v_nat, 'Nuevo Encargado local', v_name || ' fue nombrado Encargado de ' || (select name from public.organizations where id = v_org));
    end if;
  end if;
  perform private.audit('appoint', 'position', v_id, p);
  perform private.it_notice(v_org, 'Cargo nombrado', v_name || ' · ' || v_title::text || ' · ' || (select name from public.organizations where id = v_org));
  return v_id;
end $$;

-- IT adds the person it names (only name and church email); it never opens the member list
create or replace function public.it_person_add(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid := nullif(p ->> 'church_id', '')::uuid; v_email text := nullif(lower(btrim(p ->> 'email')), ''); v_id uuid; v_old public.people;
begin
  if not exists (select 1 from public.organizations where id = v_church and kind = 'church' and active) then raise exception 'Choose the church'; end if;
  if not (private.it_covers(v_church) or private.can_manage(v_church)) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'first_name'), '') = '' or coalesce(btrim(p ->> 'last_name'), '') = '' then raise exception 'Enter first and last name'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email'; end if;
  if not exists (select 1 from public.allowed_domains where active and domain = split_part(v_email, '@', 2)) then raise exception 'Use a church email'; end if;
  select * into v_old from public.people where lower(email) = v_email;
  if found then
    if private.it_covers(v_old.church_id) or private.can_manage(v_old.church_id) then return v_old.id; end if;
    raise exception 'That email already belongs to another person';
  end if;
  insert into public.people(church_id, first_name, last_name, email, created_by)
  values (v_church, btrim(p ->> 'first_name'), btrim(p ->> 'last_name'), v_email, auth.uid()) returning id into v_id;
  update public.people set user_id = (select u.id from auth.users u where lower(u.email) = v_email limit 1) where id = v_id;
  perform private.audit('create', 'person', v_id, jsonb_build_object('organization_id', v_church, 'by', 'it', 'email', v_email));
  perform private.it_notice(v_church, 'Persona agregada', btrim(p ->> 'first_name') || ' ' || btrim(p ->> 'last_name') || ' · ' || v_email);
  return v_id;
end $$;

-- Structure: IT adds zones and churches like Finance (IT nacional: zones and churches of its country; IT de zona:
-- churches of its zone; IT local: societies and departments of its church)
create or replace function public.org_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_parent uuid; v_kind public.org_kind; v_row public.organizations; v_it boolean;
begin
  if v_id is null then
    v_parent := (p ->> 'parent_id')::uuid; v_kind := (p ->> 'kind')::public.org_kind;
    select * into v_row from public.organizations where id = v_parent and active;
    if not found then raise exception 'Choose where it belongs'; end if;
    if not ((v_row.kind = 'international' and v_kind = 'national') or (v_row.kind = 'national' and v_kind = 'zone')
            or (v_row.kind = 'zone' and v_kind = 'church') or (v_row.kind = 'church' and v_kind in ('society','department'))) then
      raise exception 'That kind cannot go there';
    end if;
    v_it := private.it_covers(v_parent) and (
         (private.my_it_kind() = 'national' and v_kind in ('zone','church'))
      or (private.my_it_kind() in ('national','zone') and v_kind = 'church')
      or (v_kind in ('society','department')));
    if v_kind in ('society','department') then
      if not (private.leads_church(v_parent) or private.has_power_above(v_parent) or private.can_manage(v_parent) or v_it) then raise exception 'Not allowed'; end if;
    elsif not (private.can_manage(v_parent) or v_it) then raise exception 'Not allowed';
    end if;
    insert into public.organizations(kind, name, parent_id, subtype, country_code, address, city, state, phone, contact_email, service_times, is_public)
    values (v_kind, btrim(p ->> 'name'), v_parent, nullif(p ->> 'subtype', ''), nullif(p ->> 'country_code', ''), p ->> 'address', p ->> 'city',
            p ->> 'state', p ->> 'phone', nullif(lower(p ->> 'contact_email'), ''), p ->> 'service_times', coalesce((p ->> 'is_public')::boolean, false))
    returning id into v_id;
    if v_kind = 'church' then
      insert into public.organizations(kind, name, parent_id, subtype)
      select 'society', s.n, v_id, s.t from (values ('Sociedad Femenil','femenil'),('Sociedad Varonil','varonil'),
                                                    ('Sociedad Juvenil','juvenil'),('Sociedad Infantil','infantil')) s(n, t);
    end if;
    perform private.audit('create', 'organization', v_id, p);
    perform private.it_notice(v_id, 'Lugar agregado', btrim(p ->> 'name'));
  else
    select * into v_row from public.organizations where id = v_id;
    if not found then raise exception 'Not found'; end if;
    if not (private.can_manage(v_id) or private.it_may(v_id)) then raise exception 'Not allowed'; end if;
    update public.organizations set
      name = coalesce(nullif(btrim(p ->> 'name'), ''), name), subtype = coalesce(p ->> 'subtype', subtype),
      address = p ->> 'address', city = p ->> 'city', state = p ->> 'state', phone = p ->> 'phone',
      contact_email = nullif(lower(p ->> 'contact_email'), ''), service_times = p ->> 'service_times',
      is_public = coalesce((p ->> 'is_public')::boolean, is_public)
    where id = v_id;
    perform private.audit('update', 'organization', v_id, p);
    perform private.it_notice(v_id, 'Lugar actualizado', v_row.name);
  end if;
  return v_id;
end $$;

-- the structure is visible to IT too (only names and public details of places)
create or replace function public.org_tree() returns table (id uuid, kind public.org_kind, name text, parent_id uuid, subtype text, country_code text, address text,
  city text, state text, phone text, contact_email text, service_times text, is_public boolean, managed boolean, readable boolean, age_min integer, age_max integer, sex_rule text)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.kind, o.name, o.parent_id, o.subtype, o.country_code, o.address, o.city, o.state, o.phone,
         o.contact_email, o.service_times, o.is_public, private.can_manage(o.id), private.can_read_org(o.id), o.age_min, o.age_max, o.sex_rule
  from public.organizations o where o.active and (private.has_any_position() or exists (select 1 from private.it_orgs()))
  order by o.kind, o.name
$$;

create or replace function public.app_context() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', auth.jwt() ->> 'email',
    'is_master', private.is_master(),
    'reads_feedback', private.reads_feedback(),
    'prefs', (select jsonb_build_object('language', language, 'appearance', appearance, 'accent', accent) from public.user_preferences where user_id = auth.uid()),
    'person', (select jsonb_build_object('id', id, 'first_name', first_name, 'last_name', last_name, 'sex', sex, 'church_id', church_id, 'preaches', preaches)
               from public.people where id = private.my_person()),
    'obrero', (select jsonb_build_object('rank', rank, 'status', status) from public.obreros where person_id = private.my_person() and private.church_domain()),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'custom_title', p.custom_title,
                      'organization_id', o.id, 'kind', o.kind, 'org_name', o.name, 'parent_id', o.parent_id) order by o.kind)
                    from public.positions p join public.organizations o on o.id = p.organization_id
                    where p.person_id = private.my_person() and p.end_date is null), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(jsonb_build_object('app', a.app, 'role', a.role, 'organization_id', a.organization_id, 'org_name', o.name))
                    from public.app_access a join public.organizations o on o.id = a.organization_id
                    where a.person_id = private.my_person() and a.ended_at is null), '[]'::jsonb),
    'it_orgs', coalesce((select jsonb_agg(jsonb_build_object('organization_id', o.id, 'kind', o.kind, 'org_name', o.name))
                    from private.it_orgs() i join public.organizations o on o.id = i), '[]'::jsonb),
    'it_kind', private.my_it_kind(),
    'manages_access', private.is_master() or exists (select 1 from private.it_orgs()) or exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                    and p.title in ('encargado','suplente','secretario') and exists (select 1 from public.organizations o where o.id = p.organization_id and o.kind in ('international','national','zone','church'))),
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'read_orgs', coalesce((select jsonb_agg(r) from (select distinct r from private.read_orgs() r) x), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb),
    'no_zone_officers', coalesce((select jsonb_agg(z.id) from public.organizations z join public.organizations n on n.id = z.parent_id where z.kind = 'zone' and not n.zone_officers), '[]'::jsonb),
    'my_preaching', (select count(*) from public.preaching_assignments a where a.preacher_person = private.my_person() and a.service_date >= current_date and a.status in ('pendiente','confirmado')),
    'notices_unread', (select count(*) from public.person_notices n where n.person_id = private.my_person() and n.read_at is null))
$$;

revoke execute on function public.it_person_add(jsonb) from public, anon;
grant execute on function public.it_person_add(jsonb) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['private.has_zones(uuid)','private.it_orgs()','private.my_it_kind()','private.it_covers(uuid)','private.it_may(uuid)',
                           'private.admin_access(uuid)','private.it_notice(uuid,text,text)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
