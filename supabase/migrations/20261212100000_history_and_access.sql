-- Change history on screen, and "Accesos y configuración": app access per app (separate from positions),
-- blocking a person's access, and the Master Administrator's settings (church domains, administrators).

-- ---------- change history: every row knows its organization and the reason given ----------
alter table public.audit_log add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.audit_log add column if not exists reason text;
create index if not exists audit_org_at on public.audit_log(organization_id, at desc);
create index if not exists audit_entity on public.audit_log(entity_id, at desc);

create or replace function private.audit_org(p_entity text, p_id uuid, p_details jsonb) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_entity in ('person','people','membership') then (select church_id from public.people where id = p_id)
    when p_entity = 'organization' then p_id
    when p_entity = 'position' then (select organization_id from public.positions where id = p_id)
    when p_entity = 'family' then (select church_id from public.families where id = p_id)
    when p_entity = 'file' then (select organization_id from public.files where id = p_id)
    else nullif(p_details ->> 'organization_id', '')::uuid end
$$;
create or replace function private.audit_fill() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.organization_id := coalesce(new.organization_id, private.audit_org(new.entity, new.entity_id, new.details));
  new.reason := coalesce(new.reason, nullif(btrim(new.details ->> 'reason'), ''));
  return new;
end $$;
drop trigger if exists audit_fill on public.audit_log;
create trigger audit_fill before insert on public.audit_log for each row execute function private.audit_fill();
update public.audit_log set organization_id = private.audit_org(entity, entity_id, details) where organization_id is null;
update public.audit_log set reason = nullif(btrim(details ->> 'reason'), '') where reason is null;

-- ---------- app access, separate from positions ----------
create table public.app_access (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  app text not null check (app in ('secretaria','obreros','congregacion')),
  organization_id uuid not null references public.organizations(id),
  role text not null check (role in ('ayudante','lectura','usuario')),
  note text,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  ended_at timestamptz, end_reason text
);
create unique index app_access_one on public.app_access(person_id, app, organization_id) where ended_at is null;
alter table public.app_access enable row level security;
-- read and write only through the functions below

alter table public.people add column if not exists access_blocked_at timestamptz;
alter table public.people add column if not exists access_blocked_reason text;

-- A blocked person is nobody to the database: every rule below starts from my_person().
create or replace function private.my_person() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.people where user_id = auth.uid() and status = 'active' and access_blocked_at is null
$$;

-- "Ayudante de secretaría" works like the secretary of that place (no appointments); "lectura" only reads.
create or replace function private.admin_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id from public.organizations o where private.is_master() and o.kind = 'international'
  union
  select p.organization_id from public.positions p join public.organizations o on o.id = p.organization_id
  where p.person_id = private.my_person() and p.end_date is null
    and p.title in ('encargado','suplente','secretario') and o.kind in ('international','national','zone','church')
  union
  select a.organization_id from public.app_access a join public.organizations o on o.id = a.organization_id
  where a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria' and a.role = 'ayudante'
    and o.kind in ('international','national','zone','church')
$$;
create or replace function private.read_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m from private.managed_orgs() m
  union
  select d from public.app_access a cross join lateral private.descendants(a.organization_id) d
  where a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria' and a.role = 'lectura'
$$;
create or replace function private.can_read_org(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from private.read_orgs() r where r = p_org)
$$;
create or replace function private.has_any_position() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master()
    or exists (select 1 from public.positions where person_id = private.my_person() and end_date is null)
    or exists (select 1 from public.app_access where person_id = private.my_person() and ended_at is null and app = 'secretaria')
$$;
create or replace function private.can_read_person(p_person uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.people pe where pe.id = p_person and (
      pe.id = private.my_person()
      or private.can_read_org(pe.church_id)
      or exists (select 1 from public.memberships m join private.society_orgs() s on s = m.organization_id where m.person_id = pe.id)))
$$;
drop policy if exists families_read on public.families;
create policy families_read on public.families for select to authenticated using (private.can_read_org(church_id));
grant execute on function private.read_orgs(), private.can_read_org(uuid) to authenticated;

-- Sign-in: also people with an access grant; never a blocked person.
create or replace function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_email text := lower(new.email);
begin
  if not exists (select 1 from public.allowed_domains where active and domain = split_part(v_email, '@', 2)) then
    raise exception 'This email domain is not approved for Secretaría IDDI';
  end if;
  if exists (select 1 from public.people where lower(email) = v_email and access_blocked_at is not null) then
    raise exception 'This account has been blocked';
  end if;
  if not exists (select 1 from public.app_admins where email = v_email)
     and not exists (select 1 from public.people pe where lower(pe.email) = v_email and pe.status = 'active' and (
           exists (select 1 from public.positions po where po.person_id = pe.id and po.end_date is null)
        or exists (select 1 from public.app_access a where a.person_id = pe.id and a.ended_at is null))) then
    raise exception 'This email has not been invited to Secretaría IDDI';
  end if;
  update public.people set user_id = new.id where lower(email) = v_email and user_id is null;
  return new;
end $$;

-- Who may manage access in this place: its administrators (Encargado, Suplente, Secretario) and the levels above.
create or replace function private.can_admin_access(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (
    select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
      and p.title in ('encargado','suplente','secretario')
      and p.organization_id in (select private.ancestors(p_org)))
$$;
grant execute on function private.can_admin_access(uuid) to authenticated;

create or replace function public.access_list(p_org uuid) returns table (
  person_id uuid, name text, email text, church text, signed_in boolean, last_sign_in timestamptz, blocked boolean, blocked_reason text,
  positions jsonb, grants jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_admin_access(p_org) then raise exception 'Not allowed'; end if;
  return query
  with scope as (select d from private.descendants(p_org) d),
  ppl as (
    select pe.* from public.people pe where pe.church_id in (select d from scope) and (
      pe.access_blocked_at is not null
      or exists (select 1 from public.positions po where po.person_id = pe.id and po.end_date is null)
      or exists (select 1 from public.app_access a where a.person_id = pe.id and a.ended_at is null))
    union
    select pe.* from public.people pe where exists (select 1 from public.positions po where po.person_id = pe.id and po.end_date is null and po.organization_id in (select d from scope))
  )
  select pe.id, pe.first_name || ' ' || pe.last_name, pe.email, c.name, pe.user_id is not null, u.last_sign_in_at,
    pe.access_blocked_at is not null, pe.access_blocked_reason,
    coalesce((select jsonb_agg(jsonb_build_object('title', po.title, 'custom_title', po.custom_title, 'org', o.name, 'kind', o.kind))
              from public.positions po join public.organizations o on o.id = po.organization_id where po.person_id = pe.id and po.end_date is null), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'app', a.app, 'role', a.role, 'org', o.name, 'organization_id', a.organization_id, 'note', a.note, 'since', a.granted_at))
              from public.app_access a join public.organizations o on o.id = a.organization_id where a.person_id = pe.id and a.ended_at is null), '[]')
  from ppl pe join public.organizations c on c.id = pe.church_id left join auth.users u on u.id = pe.user_id
  order by pe.last_name, pe.first_name;
end $$;

create or replace function public.access_grant(p_person uuid, p_app text, p_org uuid, p_role text, p_note text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_church uuid;
begin
  if not private.can_admin_access(p_org) then raise exception 'Not allowed'; end if;
  select church_id into v_church from public.people where id = p_person and status = 'active';
  if v_church is null then raise exception 'Choose an active person'; end if;
  if not private.can_read_person(p_person) and not private.is_master() then raise exception 'Not allowed'; end if;
  if p_app not in ('secretaria','obreros','congregacion') or p_role not in ('ayudante','lectura','usuario') then raise exception 'Choose the app and the kind of access'; end if;
  if p_app = 'secretaria' and p_role = 'usuario' then raise exception 'Choose the kind of access'; end if;
  if p_app <> 'secretaria' and p_role <> 'usuario' then p_role := 'usuario'; end if;
  if not exists (select 1 from public.people where id = p_person and email is not null) then raise exception 'This person needs a church email first'; end if;
  insert into public.app_access(person_id, app, organization_id, role, note, granted_by)
  values (p_person, p_app, p_org, p_role, nullif(btrim(p_note), ''), auth.uid()) returning id into v_id;
  perform private.audit('grant', 'access', v_id, jsonb_build_object('organization_id', p_org, 'person', p_person, 'app', p_app, 'role', p_role, 'reason', p_note));
  return v_id;
exception when unique_violation then raise exception 'This person already has that access';
end $$;

create or replace function public.access_end(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.app_access;
begin
  select * into v from public.app_access where id = p_id and ended_at is null;
  if not found or not private.can_admin_access(v.organization_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.app_access set ended_at = now(), end_reason = btrim(p_reason) where id = p_id;
  perform private.audit('revoke', 'access', p_id, jsonb_build_object('organization_id', v.organization_id, 'person', v.person_id, 'app', v.app, 'reason', p_reason));
end $$;

-- Blocking removes access to every app at once (used for suspensions). Only levels above the person's church,
-- or the Master Administrator; never oneself.
create or replace function public.access_block(p_person uuid, p_on boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid;
begin
  select church_id into v_church from public.people where id = p_person;
  if v_church is null then raise exception 'Not found'; end if;
  if p_person = private.my_person() then raise exception 'You cannot block yourself'; end if;
  if not (private.is_master() or private.has_power_above(v_church)) then raise exception 'Only the zone or a higher level can block access'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.people set access_blocked_at = case when p_on then now() end, access_blocked_reason = case when p_on then btrim(p_reason) end where id = p_person;
  perform private.audit(case when p_on then 'block' else 'unblock' end, 'person', p_person, jsonb_build_object('reason', p_reason));
end $$;

-- ---------- Master Administrator settings ----------
create or replace function public.settings_get() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.is_master() then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'domains', coalesce((select jsonb_agg(jsonb_build_object('domain', domain, 'active', active) order by domain) from public.allowed_domains), '[]'),
    'admins', coalesce((select jsonb_agg(email order by email) from public.app_admins), '[]'));
end $$;
create or replace function public.settings_domain(p_domain text, p_active boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text := lower(btrim(p_domain));
begin
  if not private.is_master() then raise exception 'Not allowed'; end if;
  if v !~ '^[a-z0-9.-]+\.[a-z]{2,}$' then raise exception 'Enter a domain like iddioakland.org'; end if;
  insert into public.allowed_domains(domain, active) values (v, p_active) on conflict (domain) do update set active = excluded.active;
  perform private.audit('domain', 'settings', null, jsonb_build_object('domain', v, 'active', p_active));
end $$;
create or replace function public.settings_admin(p_email text, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text := lower(btrim(p_email));
begin
  if not private.is_master() then raise exception 'Not allowed'; end if;
  if v !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then raise exception 'Enter a valid email'; end if;
  if not p_on and v = lower(auth.jwt() ->> 'email') then raise exception 'You cannot remove yourself'; end if;
  if p_on then insert into public.app_admins(email) values (v) on conflict do nothing; else delete from public.app_admins where email = v; end if;
  perform private.audit(case when p_on then 'admin_add' else 'admin_remove' end, 'settings', null, jsonb_build_object('email', v));
end $$;

-- ---------- history on screen ----------
create or replace function public.history(p_org uuid, p_person uuid default null, p_entity text default null, p_limit int default 200)
returns table (at timestamptz, who text, action text, entity text, entity_id uuid, what text, org_name text, reason text, details jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_church uuid;
begin
  if p_person is not null then
    select church_id into v_church from public.people where id = p_person;
    if v_church is null or not private.can_read_org(v_church) then raise exception 'Not allowed'; end if;
  elsif not private.can_read_org(p_org) then raise exception 'Not allowed';
  end if;
  return query
  select l.at,
    coalesce((select pe.first_name || ' ' || pe.last_name from public.people pe where pe.user_id = l.user_id limit 1), (select u.email::text from auth.users u where u.id = l.user_id), '—'),
    l.action, l.entity, l.entity_id,
    case
      when l.entity in ('person','people','membership') then (select pe.first_name || ' ' || pe.last_name from public.people pe where pe.id = l.entity_id)
      when l.entity = 'organization' then (select o.name from public.organizations o where o.id = l.entity_id)
      when l.entity = 'position' then (select po.title::text || ' · ' || pe.first_name || ' ' || pe.last_name from public.positions po join public.people pe on pe.id = po.person_id where po.id = l.entity_id)
      when l.entity = 'family' then (select f.name from public.families f where f.id = l.entity_id)
      when l.entity = 'file' then (select f.name from public.files f where f.id = l.entity_id)
      when l.entity = 'access' then (select pe.first_name || ' ' || pe.last_name from public.app_access a join public.people pe on pe.id = a.person_id where a.id = l.entity_id)
      else null end,
    o.name, l.reason, l.details - 'admin_notes' - 'id' - 'church_id' - 'family_id' - 'organization_id' - 'person_id' - 'person'
  from public.audit_log l left join public.organizations o on o.id = l.organization_id
  where (p_person is null or l.entity_id = p_person or (l.details ->> 'person')::text = p_person::text
         or l.entity_id in (select po.id from public.positions po where po.person_id = p_person)
         or l.entity_id in (select a.id from public.app_access a where a.person_id = p_person))
    and (p_person is not null or l.organization_id in (select d from private.descendants(p_org) d))
    and (p_entity is null or l.entity = p_entity)
  order by l.at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end $$;

-- app_context: access grants, and whether the person sees "Accesos y configuración"
create or replace function public.app_context() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', auth.jwt() ->> 'email',
    'is_master', private.is_master(),
    'reads_feedback', private.reads_feedback(),
    'prefs', (select jsonb_build_object('language', language, 'appearance', appearance, 'accent', accent) from public.user_preferences where user_id = auth.uid()),
    'person', (select jsonb_build_object('id', id, 'first_name', first_name, 'last_name', last_name, 'sex', sex, 'church_id', church_id)
               from public.people where id = private.my_person()),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'custom_title', p.custom_title,
                      'organization_id', o.id, 'kind', o.kind, 'org_name', o.name) order by o.kind)
                    from public.positions p join public.organizations o on o.id = p.organization_id
                    where p.person_id = private.my_person() and p.end_date is null), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(jsonb_build_object('app', a.app, 'role', a.role, 'organization_id', a.organization_id, 'org_name', o.name))
                    from public.app_access a join public.organizations o on o.id = a.organization_id
                    where a.person_id = private.my_person() and a.ended_at is null), '[]'::jsonb),
    'manages_access', private.is_master() or exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                    and p.title in ('encargado','suplente','secretario') and exists (select 1 from public.organizations o where o.id = p.organization_id and o.kind in ('international','national','zone','church'))),
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'read_orgs', coalesce((select jsonb_agg(r) from (select distinct r from private.read_orgs() r) x), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb))
$$;

revoke execute on function public.access_list(uuid), public.access_grant(uuid,text,uuid,text,text), public.access_end(uuid,text),
  public.access_block(uuid,boolean,text), public.settings_get(), public.settings_domain(text,boolean), public.settings_admin(text,boolean),
  public.history(uuid,uuid,text,int) from public, anon;
grant execute on function public.access_list(uuid), public.access_grant(uuid,text,uuid,text,text), public.access_end(uuid,text),
  public.access_block(uuid,boolean,text), public.settings_get(), public.settings_domain(text,boolean), public.settings_admin(text,boolean),
  public.history(uuid,uuid,text,int) to authenticated;
revoke execute on function private.audit_fill() from authenticated;

-- org_tree: also says which places this person may only read
drop function if exists public.org_tree();
create function public.org_tree() returns table (
  id uuid, kind public.org_kind, name text, parent_id uuid, subtype text, country_code text,
  address text, city text, state text, phone text, contact_email text, service_times text, is_public boolean, managed boolean, readable boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.kind, o.name, o.parent_id, o.subtype, o.country_code, o.address, o.city, o.state, o.phone,
         o.contact_email, o.service_times, o.is_public, private.can_manage(o.id), private.can_read_org(o.id)
  from public.organizations o where o.active and private.has_any_position()
  order by o.kind, o.name
$$;
revoke execute on function public.org_tree() from public, anon;
grant execute on function public.org_tree() to authenticated;
