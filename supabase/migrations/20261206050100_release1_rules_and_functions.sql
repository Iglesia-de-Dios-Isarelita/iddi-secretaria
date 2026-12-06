-- Release 1 — read rules, sign-in check and the functions the app calls.

-- ---------- helpers (used inside policies and functions) ----------
create or replace function private.descendants(p_root uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive t(id) as (select p_root union all select o.id from public.organizations o join t on o.parent_id = t.id)
  select id from t
$$;

create or replace function private.ancestors(p_org uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive t(id, parent_id) as (
    select id, parent_id from public.organizations where id = p_org
    union all select o.id, o.parent_id from public.organizations o join t on o.id = t.parent_id)
  select id from t
$$;

create or replace function private.is_master() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.app_admins where email = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

create or replace function private.my_person() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.people where user_id = auth.uid() and status = 'active'
$$;

-- Organizations where the person leads (Encargado, Suplente or Secretario) at international, national, zone or church level.
create or replace function private.admin_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id from public.organizations o where private.is_master() and o.kind = 'international'
  union
  select p.organization_id from public.positions p join public.organizations o on o.id = p.organization_id
  where p.person_id = private.my_person() and p.end_date is null
    and p.title in ('encargado','suplente','secretario') and o.kind in ('international','national','zone','church')
$$;

create or replace function private.managed_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct d from private.admin_orgs() a cross join lateral private.descendants(a) d
$$;

create or replace function private.can_manage(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from private.managed_orgs() m where m = p_org)
$$;

-- True when the person leads an organization above this one (a zone over its churches, a nation over its zones...).
create or replace function private.has_power_above(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from private.ancestors(p_org) a join private.admin_orgs() m on m = a where a <> p_org)
$$;

-- Encargado or Suplente of this church.
create or replace function private.leads_church(p_church uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                 and p.organization_id = p_church and p.title in ('encargado','suplente'))
$$;

-- Societies and departments where the person is Líder or Secretario.
create or replace function private.society_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.organization_id from public.positions p join public.organizations o on o.id = p.organization_id
  where p.person_id = private.my_person() and p.end_date is null and p.title in ('lider','secretario')
    and o.kind in ('society','department')
$$;

create or replace function private.has_any_position() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (select 1 from public.positions where person_id = private.my_person() and end_date is null)
$$;

create or replace function private.can_read_person(p_person uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.people pe where pe.id = p_person and (
      pe.id = private.my_person()
      or private.can_manage(pe.church_id)
      or exists (select 1 from public.memberships m join private.society_orgs() s on s = m.organization_id where m.person_id = pe.id)))
$$;

create or replace function private.audit(p_action text, p_entity text, p_id uuid, p_details jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log(user_id, action, entity, entity_id, details) values (auth.uid(), p_action, p_entity, p_id, p_details)
$$;

grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;
revoke execute on function private.audit(text, text, uuid, jsonb) from authenticated;

-- ---------- read rules ----------
create policy orgs_read on public.organizations for select to authenticated using (private.has_any_position());
create policy people_read on public.people for select to authenticated using (private.can_read_person(id));
create policy families_read on public.families for select to authenticated using (private.can_manage(church_id));
create policy memberships_read on public.memberships for select to authenticated using (private.can_read_person(person_id));
create policy positions_read on public.positions for select to authenticated using (private.has_any_position());
create policy notifications_read on public.notifications for select to authenticated
  using (exists (select 1 from private.admin_orgs() a where a = organization_id));
create policy audit_read on public.audit_log for select to authenticated using (private.is_master());

-- ---------- sign-in: only invited church emails ----------
create or replace function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_email text := lower(new.email);
begin
  if not exists (select 1 from public.allowed_domains where active and domain = split_part(v_email, '@', 2)) then
    raise exception 'This email domain is not approved for Secretaría IDDI';
  end if;
  if not exists (select 1 from public.app_admins where email = v_email)
     and not exists (select 1 from public.people pe join public.positions po on po.person_id = pe.id and po.end_date is null
                     where lower(pe.email) = v_email and pe.status = 'active') then
    raise exception 'This email has not been invited to Secretaría IDDI';
  end if;
  update public.people set user_id = new.id where lower(email) = v_email and user_id is null;
  return new;
end $$;
create trigger secretaria_auth_user_created after insert on auth.users
  for each row execute function private.on_auth_user_created();

-- ---------- functions the app calls ----------
create or replace function public.app_context() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', auth.jwt() ->> 'email',
    'is_master', private.is_master(),
    'person', (select jsonb_build_object('id', id, 'first_name', first_name, 'last_name', last_name, 'sex', sex, 'church_id', church_id)
               from public.people where id = private.my_person()),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'custom_title', p.custom_title,
                      'organization_id', o.id, 'kind', o.kind, 'org_name', o.name) order by o.kind)
                    from public.positions p join public.organizations o on o.id = p.organization_id
                    where p.person_id = private.my_person() and p.end_date is null), '[]'::jsonb),
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb))
$$;

create or replace function public.org_tree() returns table (
  id uuid, kind public.org_kind, name text, parent_id uuid, subtype text, country_code text,
  address text, city text, state text, phone text, contact_email text, service_times text, is_public boolean, managed boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.kind, o.name, o.parent_id, o.subtype, o.country_code, o.address, o.city, o.state, o.phone,
         o.contact_email, o.service_times, o.is_public, private.can_manage(o.id)
  from public.organizations o where o.active and private.has_any_position()
  order by o.kind, o.name
$$;

create or replace function public.org_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_parent uuid; v_kind public.org_kind; v_row public.organizations;
begin
  if v_id is null then
    v_parent := (p ->> 'parent_id')::uuid; v_kind := (p ->> 'kind')::public.org_kind;
    select * into v_row from public.organizations where id = v_parent and active;
    if not found then raise exception 'Choose where it belongs'; end if;
    if not ((v_row.kind = 'international' and v_kind = 'national') or (v_row.kind = 'national' and v_kind = 'zone')
            or (v_row.kind = 'zone' and v_kind = 'church') or (v_row.kind = 'church' and v_kind in ('society','department'))) then
      raise exception 'That kind cannot go there';
    end if;
    if v_kind in ('society','department') then
      if not (private.leads_church(v_parent) or private.has_power_above(v_parent) or private.can_manage(v_parent)) then raise exception 'Not allowed'; end if;
    elsif not private.can_manage(v_parent) then raise exception 'Not allowed';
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
  else
    select * into v_row from public.organizations where id = v_id;
    if not found then raise exception 'Not found'; end if;
    if not private.can_manage(v_id) then raise exception 'Not allowed'; end if;
    update public.organizations set
      name = coalesce(nullif(btrim(p ->> 'name'), ''), name), subtype = coalesce(p ->> 'subtype', subtype),
      address = p ->> 'address', city = p ->> 'city', state = p ->> 'state', phone = p ->> 'phone',
      contact_email = nullif(lower(p ->> 'contact_email'), ''), service_times = p ->> 'service_times',
      is_public = coalesce((p ->> 'is_public')::boolean, is_public)
    where id = v_id;
    perform private.audit('update', 'organization', v_id, p);
  end if;
  return v_id;
end $$;

create or replace function public.person_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_church uuid := nullif(p ->> 'church_id', '')::uuid; v_old public.people; v_email text := nullif(lower(btrim(p ->> 'email')), '');
begin
  if v_id is not null then
    select * into v_old from public.people where id = v_id;
    if not found then raise exception 'Not found'; end if;
    if not private.can_manage(v_old.church_id) then raise exception 'Not allowed'; end if;
    v_church := coalesce(v_church, v_old.church_id);
  end if;
  if not exists (select 1 from public.organizations where id = v_church and kind = 'church') then raise exception 'Choose the church'; end if;
  if not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'first_name'), '') = '' or coalesce(btrim(p ->> 'last_name'), '') = '' then raise exception 'Enter first and last name'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email'; end if;
  if nullif(p ->> 'family_id', '') is not null and not exists (select 1 from public.families where id = (p ->> 'family_id')::uuid and church_id = v_church) then
    raise exception 'That family belongs to another church';
  end if;
  if v_id is null then
    insert into public.people(church_id, first_name, last_name, created_by) values (v_church, btrim(p ->> 'first_name'), btrim(p ->> 'last_name'), auth.uid())
    returning id into v_id;
  end if;
  update public.people set
    church_id = v_church, first_name = btrim(p ->> 'first_name'), last_name = btrim(p ->> 'last_name'),
    sex = nullif(p ->> 'sex', ''), birth_date = nullif(p ->> 'birth_date', '')::date, phone = nullif(p ->> 'phone', ''),
    email = v_email, address = nullif(p ->> 'address', ''), preferred_language = coalesce(nullif(p ->> 'preferred_language', ''), 'es'),
    family_id = nullif(p ->> 'family_id', '')::uuid, family_role = nullif(p ->> 'family_role', ''),
    baptism_date = nullif(p ->> 'baptism_date', '')::date, baptism_place = nullif(p ->> 'baptism_place', ''),
    presentation_date = nullif(p ->> 'presentation_date', '')::date, joined_date = nullif(p ->> 'joined_date', '')::date,
    came_from = nullif(p ->> 'came_from', ''), status = coalesce(nullif(p ->> 'status', ''), 'active')::public.person_status,
    emergency_name = nullif(p ->> 'emergency_name', ''), emergency_phone = nullif(p ->> 'emergency_phone', ''),
    abilities = nullif(p ->> 'abilities', ''), admin_notes = nullif(p ->> 'admin_notes', ''), updated_at = now(),
    user_id = coalesce(user_id, (select u.id from auth.users u where lower(u.email) = v_email limit 1))
  where id = v_id;
  perform private.audit(case when v_old.id is null then 'create' else 'update' end, 'person', v_id, p - 'admin_notes');
  return v_id;
exception when unique_violation then raise exception 'That email already belongs to another person';
end $$;

create or replace function public.person_photo_set(p_person uuid, p_path text, p_consent boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid;
begin
  select church_id into v_church from public.people where id = p_person;
  if not found or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if p_path is null then
    update public.people set photo_path = null, photo_consent_at = null where id = p_person;
  else
    if not coalesce(p_consent, false) then raise exception 'The person must give consent for the photo'; end if;
    if split_part(p_path, '/', 1) <> v_church::text then raise exception 'Not allowed'; end if;
    update public.people set photo_path = p_path, photo_consent_at = now() where id = p_person;
  end if;
  perform private.audit('photo', 'person', p_person, jsonb_build_object('removed', p_path is null));
end $$;

create or replace function public.family_save(p_id uuid, p_church uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := p_id;
begin
  if v_id is null then
    if not private.can_manage(p_church) then raise exception 'Not allowed'; end if;
    insert into public.families(church_id, name) values (p_church, btrim(p_name)) returning id into v_id;
  else
    if not exists (select 1 from public.families f where f.id = v_id and private.can_manage(f.church_id)) then raise exception 'Not allowed'; end if;
    update public.families set name = btrim(p_name) where id = v_id;
  end if;
  perform private.audit('save', 'family', v_id, jsonb_build_object('name', p_name));
  return v_id;
end $$;

create or replace function public.membership_set(p_person uuid, p_org uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid; v_parent uuid;
begin
  select church_id into v_church from public.people where id = p_person;
  select parent_id into v_parent from public.organizations where id = p_org and kind in ('society','department');
  if v_church is null or v_parent is null or v_parent <> v_church then raise exception 'That society belongs to another church'; end if;
  if not (private.can_manage(v_church) or exists (select 1 from private.society_orgs() s where s = p_org)) then raise exception 'Not allowed'; end if;
  if p_on then insert into public.memberships(person_id, organization_id) values (p_person, p_org) on conflict do nothing;
  else delete from public.memberships where person_id = p_person and organization_id = p_org; end if;
  perform private.audit(case when p_on then 'join' else 'leave' end, 'membership', p_person, jsonb_build_object('organization_id', p_org));
end $$;

-- Who may name or remove people in a position.
create or replace function private.can_appoint(p_org uuid, p_title public.position_title) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_org public.organizations;
begin
  if private.is_master() then return true; end if;
  select * into v_org from public.organizations where id = p_org;
  if v_org.kind = 'church' then
    if p_title in ('encargado','suplente') then return private.has_power_above(p_org); end if;   -- the zone (or above) names the Encargado and Suplente
    return private.leads_church(p_org) or private.has_power_above(p_org);                         -- the Encargado names his board; the zone may too
  elsif v_org.kind in ('society','department') then
    return private.leads_church(v_org.parent_id) or private.has_power_above(v_org.parent_id);
  else
    return private.has_power_above(p_org);                                                          -- zone positions by national, national by international
  end if;
end $$;
grant execute on function private.can_appoint(uuid, public.position_title) to authenticated;

create or replace function public.position_assign(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_person uuid := (p ->> 'person_id')::uuid; v_org uuid := (p ->> 'organization_id')::uuid;
        v_title public.position_title := (p ->> 'title')::public.position_title; v_id uuid; v_kind public.org_kind; v_name text; v_nat uuid;
begin
  select kind into v_kind from public.organizations where id = v_org and active;
  if not found then raise exception 'Choose where'; end if;
  if not exists (select 1 from public.people where id = v_person and status = 'active') then raise exception 'Choose an active person'; end if;
  if v_title = 'suplente' and v_kind <> 'church' then raise exception 'A Suplente is named only for a church'; end if;
  if v_title = 'tesorero' and v_kind in ('society','department') then raise exception 'Not for a society'; end if;
  if v_title = 'lider' and v_kind not in ('society','department') then raise exception 'A Líder is named for a society or department'; end if;
  if not private.can_appoint(v_org, v_title) then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.positions where person_id = v_person and organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro') then
    raise exception 'That person already holds this position';
  end if;
  update public.positions set end_date = current_date, end_reason = 'Replaced'
  where organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro';
  insert into public.positions(person_id, organization_id, title, custom_title, contact_email, is_public, appointed_by)
  values (v_person, v_org, v_title, nullif(btrim(p ->> 'custom_title'), ''), nullif(lower(p ->> 'contact_email'), ''),
          coalesce((p ->> 'is_public')::boolean, false), auth.uid())
  returning id into v_id;
  if v_kind = 'church' and v_title = 'encargado' then
    select first_name || ' ' || last_name into v_name from public.people where id = v_person;
    select a into v_nat from private.ancestors(v_org) a join public.organizations o on o.id = a where o.kind = 'national' limit 1;
    if v_nat is not null then
      insert into public.notifications(organization_id, title, body)
      values (v_nat, 'Nuevo Encargado local', v_name || ' fue nombrado Encargado de ' || (select name from public.organizations where id = v_org));
    end if;
  end if;
  perform private.audit('appoint', 'position', v_id, p);
  return v_id;
end $$;

create or replace function public.position_end(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.positions;
begin
  select * into v from public.positions where id = p_id and end_date is null;
  if not found then raise exception 'Not found'; end if;
  if not private.can_appoint(v.organization_id, v.title) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.positions set end_date = current_date, end_reason = btrim(p_reason) where id = p_id;
  perform private.audit('end', 'position', p_id, jsonb_build_object('reason', p_reason));
end $$;

-- Directory of people in charge: anyone with a position can find their counterparts in other churches, zones and countries.
create or replace function public.directory(p_subtype text default null, p_scope uuid default null) returns table (
  position_id uuid, person_name text, title public.position_title, custom_title text, contact_email text,
  organization_id uuid, org_name text, org_kind public.org_kind, subtype text, church_name text, zone_name text, country_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  with base as (
    select p.id, pe.first_name || ' ' || pe.last_name as nm, p.title, p.custom_title, p.contact_email, o.id oid, o.name oname, o.kind, o.subtype
    from public.positions p join public.people pe on pe.id = p.person_id join public.organizations o on o.id = p.organization_id
    where p.end_date is null and private.has_any_position()
      and (p_subtype is null or o.subtype = p_subtype)
      and (p_scope is null or o.id in (select private.descendants(p_scope))))
  select b.id, b.nm, b.title, b.custom_title, b.contact_email, b.oid, b.oname, b.kind, b.subtype,
         (select o.name from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'church' limit 1),
         (select o.name from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'zone' limit 1),
         (select o.name from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'national' limit 1)
  from base b order by 12, 11, 10, 7
$$;

-- People who may be ready to move to the next society (suggestion only).
create or replace function public.society_suggestions() returns table (person_id uuid, person_name text, age int, church_id uuid, from_society text, reason text)
language sql stable security definer set search_path = public, pg_temp as $$
  select pe.id, pe.first_name || ' ' || pe.last_name, extract(year from age(pe.birth_date))::int, pe.church_id, o.name,
         'Cumple 30 años o más: puede pasar a Varonil o Femenil'
  from public.people pe join public.memberships m on m.person_id = pe.id
  join public.organizations o on o.id = m.organization_id and o.subtype = 'juvenil'
  where pe.status = 'active' and pe.birth_date is not null and age(pe.birth_date) >= interval '30 years'
    and private.can_manage(pe.church_id)
$$;

revoke all on function public.app_context(), public.org_tree(), public.org_save(jsonb), public.person_save(jsonb),
  public.person_photo_set(uuid, text, boolean), public.family_save(uuid, uuid, text), public.membership_set(uuid, uuid, boolean),
  public.position_assign(jsonb), public.position_end(uuid, text), public.directory(text, uuid), public.society_suggestions() from public, anon;
grant execute on function public.app_context(), public.org_tree(), public.org_save(jsonb), public.person_save(jsonb),
  public.person_photo_set(uuid, text, boolean), public.family_save(uuid, uuid, text), public.membership_set(uuid, uuid, boolean),
  public.position_assign(jsonb), public.position_end(uuid, text), public.directory(text, uuid), public.society_suggestions() to authenticated;

-- ---------- photos (private, admins only) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/png','image/webp']);
create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and private.can_manage(nullif((storage.foldername(name))[1], '')::uuid));
create policy photos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and private.can_manage(nullif((storage.foldername(name))[1], '')::uuid));
create policy photos_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and private.can_manage(nullif((storage.foldername(name))[1], '')::uuid));
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and private.can_manage(nullif((storage.foldername(name))[1], '')::uuid));
