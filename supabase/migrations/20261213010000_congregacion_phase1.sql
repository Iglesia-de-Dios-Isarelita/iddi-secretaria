-- Congregación, first step: members sign in with a code sent to their email (any email the Secretario local wrote
-- on their record), see their own profile and family, announcements for members and their own prayer requests.
-- Administrators (people in charge, by level) see the directory, member data for their level, approve announcements
-- and answer prayer and correction requests. No public level: public information stays on the portal.
--
-- Members get no direct table access: every read goes through the cg_* functions below, which return only
-- what a member may see (never admin notes or photos).

-- ---------- 1. Church emails keep the powers; any registered email may enter as a member ----------
create or replace function private.church_domain() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.allowed_domains
                 where active and domain = split_part(lower(coalesce(auth.jwt() ->> 'email', '')), '@', 2))
$$;
grant execute on function private.church_domain() to authenticated;

-- Positions and Secretaría access count only when the person signed in with a church email.
create or replace function private.has_any_position() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or (private.church_domain() and (
       exists (select 1 from public.positions where person_id = private.my_person() and end_date is null)
    or exists (select 1 from public.app_access where person_id = private.my_person() and ended_at is null and app = 'secretaria')))
$$;

create or replace function private.admin_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id from public.organizations o where private.is_master() and o.kind = 'international'
  union
  select p.organization_id from public.positions p join public.organizations o on o.id = p.organization_id
  where private.church_domain() and p.person_id = private.my_person() and p.end_date is null
    and p.title in ('encargado','suplente','secretario') and o.kind in ('international','national','zone','church')
  union
  select a.organization_id from public.app_access a join public.organizations o on o.id = a.organization_id
  where private.church_domain() and a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria' and a.role = 'ayudante'
    and o.kind in ('international','national','zone','church')
$$;

create or replace function private.society_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.organization_id from public.positions p join public.organizations o on o.id = p.organization_id
  where private.church_domain() and p.person_id = private.my_person() and p.end_date is null and p.title in ('lider','secretario')
    and o.kind in ('society','department')
$$;

create or replace function private.read_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m from private.managed_orgs() m
  union
  select d from public.app_access a cross join lateral private.descendants(a.organization_id) d
  where private.church_domain() and a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria' and a.role = 'lectura'
$$;

-- A plain member reads nothing directly; people with a position still read their own record as before.
create or replace function private.can_read_person(p_person uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.people pe where pe.id = p_person and (
      (pe.id = private.my_person() and private.has_any_position())
      or private.can_read_org(pe.church_id)
      or exists (select 1 from public.memberships m join private.society_orgs() s on s = m.organization_id where m.person_id = pe.id)))
$$;

-- Members ask the secretary to change their name; people in charge may still correct their own.
create or replace function public.set_my_name(p_first text, p_last text, p_sex text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person();
begin
  if v_me is null then raise exception 'Your record is not set up yet'; end if;
  if not private.has_any_position() then raise exception 'Not allowed'; end if;
  if char_length(trim(coalesce(p_first,''))) < 2 or char_length(trim(coalesce(p_last,''))) < 2 then raise exception 'Enter your first and last name'; end if;
  if p_sex not in ('M','F') then raise exception 'Choose brother or sister'; end if;
  update public.people set first_name = trim(p_first), last_name = trim(p_last), sex = p_sex where id = v_me;
  perform private.audit('update_own_name', 'people', v_me, jsonb_build_object('first_name', trim(p_first), 'last_name', trim(p_last)));
end $$;

-- Sign-in: church emails with a position or access (as before), or any email that the Secretario local wrote
-- on an active member's record (Congregación). Everyone else is refused before any code is sent.
create or replace function private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_email text := lower(new.email);
        v_church boolean := exists (select 1 from public.allowed_domains where active and domain = split_part(lower(new.email), '@', 2));
begin
  if exists (select 1 from public.people where lower(email) = v_email and access_blocked_at is not null) then
    raise exception 'This account has been blocked';
  end if;
  if v_church and (exists (select 1 from public.app_admins where email = v_email)
     or exists (select 1 from public.people pe where lower(pe.email) = v_email and pe.status = 'active' and (
           exists (select 1 from public.positions po where po.person_id = pe.id and po.end_date is null)
        or exists (select 1 from public.app_access a where a.person_id = pe.id and a.ended_at is null)))) then
    null;
  elsif exists (select 1 from public.people pe where lower(pe.email) = v_email and pe.status = 'active') then
    null;   -- a member of a church: may enter Congregación only
  else
    raise exception 'This email has not been invited to Secretaría IDDI';
  end if;
  update public.people set user_id = new.id where lower(email) = v_email and user_id is null;
  return new;
end $$;

-- ---------- 2. Who is an administrator in Congregación, and what they may read ----------
-- People in charge (any current position) with a church email, Secretaría access, Congregación access, or the master.
create or replace function private.cg_scope_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select r from private.read_orgs() r
  union
  select s from private.society_orgs() s
  union
  select d from public.app_access a cross join lateral private.descendants(a.organization_id) d
  where private.church_domain() and a.person_id = private.my_person() and a.ended_at is null and a.app = 'congregacion'
$$;
create or replace function private.cg_is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.has_any_position()
      or (private.church_domain() and exists (select 1 from public.app_access where person_id = private.my_person() and ended_at is null and app = 'congregacion'))
$$;
-- May this administrator see this person's member data?
create or replace function private.cg_can_read_person(p_person uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.people pe where pe.id = p_person and (
      exists (select 1 from private.cg_scope_orgs() s where s = pe.church_id)
      or exists (select 1 from public.memberships m join private.cg_scope_orgs() s on s = m.organization_id where m.person_id = pe.id)))
$$;
-- The church a society or department belongs to (or the organization itself).
create or replace function private.level_org(p_org uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case when o.kind in ('society','department') then o.parent_id else o.id end from public.organizations o where o.id = p_org
$$;
grant execute on function private.cg_scope_orgs(), private.cg_is_admin(), private.cg_can_read_person(uuid), private.level_org(uuid) to authenticated;

-- ---------- 3. Tables ----------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),   -- church, zone, nation, international, or a society
  society_subtype text check (society_subtype in ('femenil','varonil','juvenil','infantil')),  -- only that society's members
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 3 and 4000),
  status text not null default 'draft' check (status in ('draft','pending','published','rejected','withdrawn')),
  expires_on date,
  author_user uuid references auth.users(id) on delete set null,
  author_person uuid references public.people(id) on delete set null,
  reject_reason text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_org on public.announcements(organization_id, status);
create table public.announcement_approvals (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  as_title text not null,       -- encargado, suplente, secretario, master
  approved_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create table public.prayer_requests (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  church_id uuid not null references public.organizations(id),
  body text not null check (char_length(btrim(body)) between 3 and 2000),
  only_encargado boolean not null default false,   -- true: only the Encargado and Suplente; false: also the Secretario local
  status text not null default 'open' check (status in ('open','praying','answered','closed')),
  testimony text check (testimony is null or char_length(testimony) <= 2000),
  leader_note text check (leader_note is null or char_length(leader_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index prayer_church on public.prayer_requests(church_id, status);
create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  church_id uuid not null references public.organizations(id),
  message text not null check (char_length(btrim(message)) between 3 and 2000),
  status text not null default 'open' check (status in ('open','done','declined')),
  note text check (note is null or char_length(note) <= 1000),
  handled_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index corrections_church on public.correction_requests(church_id, status);
alter table public.announcements enable row level security;
alter table public.announcement_approvals enable row level security;
alter table public.prayer_requests enable row level security;
alter table public.correction_requests enable row level security;
-- no direct reads or writes: everything goes through the functions below

-- ---------- 4. Member side ----------
create or replace function public.cg_context() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', auth.jwt() ->> 'email',
    'is_master', private.is_master(),
    'is_admin', private.cg_is_admin(),
    'church_email', private.church_domain(),
    'prefs', (select jsonb_build_object('language', language, 'appearance', appearance, 'accent', accent) from public.user_preferences where user_id = auth.uid()),
    'person', (select jsonb_build_object('id', pe.id, 'first_name', pe.first_name, 'last_name', pe.last_name, 'sex', pe.sex, 'church_id', pe.church_id,
                 'church', c.name, 'zone', (select o.name from private.ancestors(pe.church_id) a join public.organizations o on o.id = a where o.kind = 'zone' limit 1),
                 'zone_id', (select o.id from private.ancestors(pe.church_id) a join public.organizations o on o.id = a where o.kind = 'zone' limit 1),
                 'country_id', (select o.id from private.ancestors(pe.church_id) a join public.organizations o on o.id = a where o.kind = 'national' limit 1),
                 'country', (select o.name from private.ancestors(pe.church_id) a join public.organizations o on o.id = a where o.kind = 'national' limit 1))
               from public.people pe join public.organizations c on c.id = pe.church_id where pe.id = private.my_person()),
    'positions', case when private.cg_is_admin() then coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'custom_title', p.custom_title,
                      'organization_id', o.id, 'kind', o.kind, 'org_name', o.name) order by o.kind)
                    from public.positions p join public.organizations o on o.id = p.organization_id
                    where p.person_id = private.my_person() and p.end_date is null), '[]'::jsonb) else '[]'::jsonb end,
    -- organizations where this person writes announcements (their own level) and the scope they read
    'write_orgs', case when private.cg_is_admin() then coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'subtype', o.subtype))
                    from public.organizations o where o.id in (select private.admin_orgs() union select private.society_orgs())), '[]'::jsonb) else '[]'::jsonb end,
    'scopes', case when private.cg_is_admin() then coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'parent_id', o.parent_id, 'subtype', o.subtype) order by o.kind, o.name)
                    from public.organizations o where o.active and o.id in (select private.cg_scope_orgs())), '[]'::jsonb) else '[]'::jsonb end)
$$;

-- My profile and family. Never admin notes or photos.
create or replace function public.cg_me() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person(); v public.people;
begin
  if v_me is null then raise exception 'Your record is not set up yet'; end if;
  select * into v from public.people where id = v_me;
  return jsonb_build_object(
    'person', jsonb_build_object('id', v.id, 'first_name', v.first_name, 'last_name', v.last_name, 'sex', v.sex, 'birth_date', v.birth_date,
        'phone', v.phone, 'email', v.email, 'address', v.address, 'preferred_language', v.preferred_language,
        'family_role', v.family_role, 'baptism_date', v.baptism_date, 'baptism_place', v.baptism_place, 'presentation_date', v.presentation_date,
        'joined_date', v.joined_date, 'came_from', v.came_from, 'emergency_name', v.emergency_name, 'emergency_phone', v.emergency_phone, 'abilities', v.abilities),
    'societies', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'kind', o.kind, 'subtype', o.subtype, 'since', m.since) order by o.kind, o.name)
        from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = v_me), '[]'),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'custom_title', p.custom_title, 'org_name', o.name, 'since', p.start_date))
        from public.positions p join public.organizations o on o.id = p.organization_id where p.person_id = v_me and p.end_date is null), '[]'),
    'family', case when v.family_id is null then null else jsonb_build_object(
        'name', (select name from public.families where id = v.family_id),
        'members', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'first_name', f.first_name, 'last_name', f.last_name, 'sex', f.sex,
              'family_role', f.family_role, 'birth_date', f.birth_date, 'baptism_date', f.baptism_date, 'presentation_date', f.presentation_date,
              'societies', (select coalesce(jsonb_agg(o.name order by o.name), '[]') from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = f.id))
            order by f.birth_date nulls last)
          from public.people f where f.family_id = v.family_id and f.id <> v_me and f.status = 'active'), '[]')) end,
    'leaders', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'name', pe.first_name || ' ' || pe.last_name, 'email', case when p.is_public then p.contact_email end)
          order by array_position(array['encargado','suplente','secretario','tesorero'], p.title::text))
        from public.positions p join public.people pe on pe.id = p.person_id
        where p.organization_id = v.church_id and p.end_date is null and p.title in ('encargado','suplente','secretario','tesorero')), '[]'),
    'church', (select jsonb_build_object('name', o.name, 'address', o.address, 'city', o.city, 'phone', o.phone, 'service_times', o.service_times)
        from public.organizations o where o.id = v.church_id));
end $$;

-- Announcements a member sees: published, not expired, from their church or any level above it, or for one of their societies.
create or replace function public.cg_announcements() returns table (
  id uuid, title text, body text, org_name text, org_kind public.org_kind, society_subtype text, published_at timestamptz, expires_on date)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select id, church_id from public.people where id = private.my_person()),
  mine as (select o.subtype, o.id from public.memberships m join public.organizations o on o.id = m.organization_id join me on me.id = m.person_id)
  select a.id, a.title, a.body, o.name, o.kind, a.society_subtype, a.published_at, a.expires_on
  from public.announcements a join public.organizations o on o.id = a.organization_id cross join me
  where a.status = 'published' and (a.expires_on is null or a.expires_on >= current_date)
    and (a.organization_id in (select private.ancestors(me.church_id)) or a.organization_id in (select mine.id from mine))
    and (a.society_subtype is null or a.society_subtype in (select mine.subtype from mine))
  order by a.published_at desc
  limit 100
$$;

create or replace function public.cg_prayer_submit(p_body text, p_only_encargado boolean) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person(); v_id uuid;
begin
  if v_me is null then raise exception 'Your record is not set up yet'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 3 then raise exception 'Write your request'; end if;
  if (select count(*) from public.prayer_requests where person_id = v_me and created_at > now() - interval '1 day') >= 10 then raise exception 'Too many messages, try again later'; end if;
  insert into public.prayer_requests(person_id, church_id, body, only_encargado)
  select v_me, church_id, btrim(p_body), coalesce(p_only_encargado, false) from public.people where id = v_me returning id into v_id;
  return v_id;
end $$;

create or replace function public.cg_my_prayers() returns table (id uuid, body text, only_encargado boolean, status text, testimony text, leader_note text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select id, body, only_encargado, status, testimony, leader_note, created_at from public.prayer_requests
  where person_id = private.my_person() order by created_at desc limit 100
$$;

-- The member closes their own request, optionally sharing how God answered.
create or replace function public.cg_prayer_answered(p_id uuid, p_testimony text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.prayer_requests set status = 'answered', testimony = nullif(btrim(p_testimony), ''), updated_at = now()
  where id = p_id and person_id = private.my_person();
  if not found then raise exception 'Not found'; end if;
end $$;

create or replace function public.cg_correction_submit(p_message text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person(); v_id uuid;
begin
  if v_me is null then raise exception 'Your record is not set up yet'; end if;
  if char_length(btrim(coalesce(p_message, ''))) < 3 then raise exception 'Write what needs to change'; end if;
  if (select count(*) from public.correction_requests where person_id = v_me and created_at > now() - interval '1 day') >= 10 then raise exception 'Too many messages, try again later'; end if;
  insert into public.correction_requests(person_id, church_id, message)
  select v_me, church_id, btrim(p_message) from public.people where id = v_me returning id into v_id;
  return v_id;
end $$;

create or replace function public.cg_my_corrections() returns table (id uuid, message text, status text, note text, created_at timestamptz, handled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select id, message, status, note, created_at, handled_at from public.correction_requests
  where person_id = private.my_person() order by created_at desc limit 50
$$;

-- ---------- 5. Administrators: directory and member data by level ----------
create or replace function public.cg_directory(p_scope uuid default null, p_subtype text default null) returns table (
  person_name text, title public.position_title, custom_title text, contact_email text,
  organization_id uuid, org_name text, org_kind public.org_kind, subtype text, church_id uuid, church_name text, zone_name text, country_name text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.cg_is_admin() then raise exception 'Not allowed'; end if;
  return query
  with base as (
    select pe.first_name || ' ' || pe.last_name as nm, p.title, p.custom_title, p.contact_email, o.id as oid, o.name as oname, o.kind, o.subtype
    from public.positions p join public.people pe on pe.id = p.person_id join public.organizations o on o.id = p.organization_id
    where p.end_date is null and (p_subtype is null or o.subtype = p_subtype)
      and (p_scope is null or o.id in (select private.descendants(p_scope))))
  select b.nm, b.title, b.custom_title, b.contact_email, b.oid, b.oname, b.kind, b.subtype,
         (select o.id from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'church' limit 1),
         (select o.name from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'church' limit 1),
         (select o.name from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'zone' limit 1),
         (select o.name from private.ancestors(b.oid) a join public.organizations o on o.id = a where o.kind = 'national' limit 1)
  from base b
  order by 12, 11, 10, array_position(array['encargado','suplente','secretario','tesorero','lider','otro'], b.title::text), 1;
end $$;

-- Churches to choose from in the directory (any administrator may look up any church).
create or replace function public.cg_churches() returns table (id uuid, name text, zone_name text, country_name text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.cg_is_admin() then raise exception 'Not allowed'; end if;
  return query select o.id, o.name,
    (select z.name from private.ancestors(o.id) a join public.organizations z on z.id = a where z.kind = 'zone' limit 1),
    (select z.name from private.ancestors(o.id) a join public.organizations z on z.id = a where z.kind = 'national' limit 1)
  from public.organizations o where o.kind = 'church' and o.active order by 4, 3, 2;
end $$;

-- Members in the administrator's level (a church, a zone, a nation or a society), read-only.
create or replace function public.cg_members(p_org uuid, p_society text default null) returns table (
  id uuid, first_name text, last_name text, sex text, birth_date date, age int, church_id uuid, church_name text, status public.person_status,
  phone text, email text, family_name text, baptism_date date, presentation_date date, joined_date date, societies jsonb, positions jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from private.cg_scope_orgs() s where s = p_org) then raise exception 'Not allowed'; end if;
  return query
  with scope as (select d from private.descendants(p_org) d),
  ppl as (
    select pe.* from public.people pe
    where (pe.church_id in (select d from scope)
           or exists (select 1 from public.memberships m where m.person_id = pe.id and m.organization_id = p_org))
      and private.cg_can_read_person(pe.id)
      and (p_society is null or exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id
                                        where m.person_id = pe.id and o.subtype = p_society)))
  select pe.id, pe.first_name, pe.last_name, pe.sex, pe.birth_date, extract(year from age(pe.birth_date))::int, pe.church_id, c.name, pe.status,
    pe.phone, pe.email, f.name, pe.baptism_date, pe.presentation_date, pe.joined_date,
    coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'subtype', o.subtype)) from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = pe.id), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', po.title, 'custom_title', po.custom_title, 'org', o.name)) from public.positions po join public.organizations o on o.id = po.organization_id where po.person_id = pe.id and po.end_date is null), '[]')
  from ppl pe join public.organizations c on c.id = pe.church_id left join public.families f on f.id = pe.family_id
  order by c.name, pe.last_name, pe.first_name
  limit 5000;
end $$;

-- One person's history: positions held (including past ones), societies and dates in the church.
create or replace function public.cg_person_history(p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v public.people;
begin
  if not private.cg_can_read_person(p_person) then raise exception 'Not allowed'; end if;
  select * into v from public.people where id = p_person;
  return jsonb_build_object(
    'name', v.first_name || ' ' || v.last_name, 'status', v.status, 'birth_date', v.birth_date, 'joined_date', v.joined_date, 'came_from', v.came_from,
    'baptism_date', v.baptism_date, 'baptism_place', v.baptism_place, 'presentation_date', v.presentation_date,
    'church', (select name from public.organizations where id = v.church_id),
    'societies', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'since', m.since) order by m.since) from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = v.id), '[]'),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('title', po.title, 'custom_title', po.custom_title, 'org', o.name, 'start', po.start_date, 'end', po.end_date, 'end_reason', po.end_reason) order by po.start_date desc)
        from public.positions po join public.organizations o on o.id = po.organization_id where po.person_id = v.id), '[]'));
end $$;

-- Counts per church under a level: members, each society, baptized, children presented.
create or replace function public.cg_level_summary(p_org uuid) returns table (
  church_id uuid, church_name text, zone_name text, members int, femenil int, varonil int, juvenil int, infantil int, baptized int, presented int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from private.cg_scope_orgs() s where s = p_org) then raise exception 'Not allowed'; end if;
  return query
  select c.id, c.name, (select z.name from private.ancestors(c.id) a join public.organizations z on z.id = a where z.kind = 'zone' limit 1),
    count(pe.id)::int,
    count(pe.id) filter (where exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = pe.id and o.subtype = 'femenil'))::int,
    count(pe.id) filter (where exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = pe.id and o.subtype = 'varonil'))::int,
    count(pe.id) filter (where exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = pe.id and o.subtype = 'juvenil'))::int,
    count(pe.id) filter (where exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id where m.person_id = pe.id and o.subtype = 'infantil'))::int,
    count(pe.id) filter (where pe.baptism_date is not null)::int,
    count(pe.id) filter (where pe.presentation_date is not null)::int
  from public.organizations c
  left join public.people pe on pe.church_id = c.id and pe.status = 'active'
  where c.kind = 'church' and c.active and c.id in (select private.descendants(p_org)) and c.id in (select private.cg_scope_orgs())
  group by c.id, c.name order by 3, 2;
end $$;

-- ---------- 6. Administrators: announcements with approval by level ----------
-- Who must approve, by the level of the organization (a society counts as its church):
--   church: the Encargado or the Suplente · zone: the Secretario de zona ·
--   national and international: the Encargado and the Secretario, both · the master account approves anything.
create or replace function private.my_titles_at(p_org uuid) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(p.title::text), '{}') from public.positions p
  where private.church_domain() and p.person_id = private.my_person() and p.end_date is null and p.organization_id = p_org
$$;
create or replace function private.ann_ready(p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_level uuid; v_kind public.org_kind;
begin
  select private.level_org(a.organization_id) into v_level from public.announcements a where a.id = p_id;
  select kind into v_kind from public.organizations where id = v_level;
  if exists (select 1 from public.announcement_approvals where announcement_id = p_id and as_title = 'master') then return true; end if;
  if v_kind = 'church' then
    return exists (select 1 from public.announcement_approvals where announcement_id = p_id and as_title in ('encargado','suplente'));
  elsif v_kind = 'zone' then
    return exists (select 1 from public.announcement_approvals where announcement_id = p_id and as_title = 'secretario');
  else
    return exists (select 1 from public.announcement_approvals where announcement_id = p_id and as_title = 'encargado')
       and exists (select 1 from public.announcement_approvals where announcement_id = p_id and as_title = 'secretario');
  end if;
end $$;
-- The title I approve with at this announcement's level, or null when I may not approve it.
create or replace function private.ann_my_approval_title(p_id uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_level uuid; v_kind public.org_kind; v_titles text[];
begin
  if private.is_master() then return 'master'; end if;
  select private.level_org(a.organization_id) into v_level from public.announcements a where a.id = p_id;
  select kind into v_kind from public.organizations where id = v_level;
  v_titles := private.my_titles_at(v_level);
  if v_kind = 'church' then
    return case when 'encargado' = any(v_titles) then 'encargado' when 'suplente' = any(v_titles) then 'suplente' end;
  elsif v_kind = 'zone' then
    return case when 'secretario' = any(v_titles) then 'secretario' end;
  else
    return case when 'encargado' = any(v_titles) then 'encargado' when 'secretario' = any(v_titles) then 'secretario' end;
  end if;
end $$;
-- May I write announcements for this organization? People in charge at that level, or a society's Líder or Secretario.
create or replace function private.ann_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or p_org in (select private.admin_orgs()) or p_org in (select private.society_orgs())
$$;
-- May I see this announcement in the administrators' list? Writers and approvers of its level, and levels above.
create or replace function private.ann_can_see(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.ann_can_write(p_org) or private.can_manage(p_org) or private.ann_can_write(private.level_org(p_org))
$$;
grant execute on function private.my_titles_at(uuid), private.ann_ready(uuid), private.ann_my_approval_title(uuid),
  private.ann_can_write(uuid), private.ann_can_see(uuid) to authenticated;

create or replace function public.cg_ann_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'organization_id', '')::uuid; v public.announcements;
begin
  if v_id is not null then
    select * into v from public.announcements where id = v_id;
    if not found then raise exception 'Not found'; end if;
    if v.status not in ('draft','rejected') then raise exception 'Only drafts can be changed'; end if;
    v_org := v.organization_id;
  end if;
  if v_org is null or not private.ann_can_write(v_org) then raise exception 'Not allowed'; end if;
  if char_length(btrim(coalesce(p ->> 'title', ''))) < 3 then raise exception 'Write a title'; end if;
  if char_length(btrim(coalesce(p ->> 'body', ''))) < 3 then raise exception 'Write the announcement'; end if;
  if v_id is null then
    insert into public.announcements(organization_id, title, body, author_user, author_person)
    values (v_org, btrim(p ->> 'title'), btrim(p ->> 'body'), auth.uid(), private.my_person()) returning id into v_id;
  end if;
  update public.announcements set title = btrim(p ->> 'title'), body = btrim(p ->> 'body'),
    society_subtype = case when (select kind from public.organizations where id = v_org) in ('society','department') then null else nullif(p ->> 'society_subtype', '') end,
    expires_on = nullif(p ->> 'expires_on', '')::date, status = 'draft', reject_reason = null, updated_at = now()
  where id = v_id;
  perform private.audit('save', 'announcement', v_id, jsonb_build_object('organization_id', v_org, 'title', p ->> 'title'));
  return v_id;
end $$;

-- Send for approval. When the writer is also an approver of that level, his approval is recorded at once;
-- the announcement is published as soon as every approval its level needs is in.
create or replace function public.cg_ann_submit(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.announcements; v_title text;
begin
  select * into v from public.announcements where id = p_id;
  if not found or not private.ann_can_write(v.organization_id) then raise exception 'Not allowed'; end if;
  if v.status not in ('draft','rejected') then raise exception 'Already sent'; end if;
  delete from public.announcement_approvals where announcement_id = p_id;
  update public.announcements set status = 'pending', reject_reason = null, updated_at = now() where id = p_id;
  v_title := private.ann_my_approval_title(p_id);
  if v_title is not null then
    insert into public.announcement_approvals(announcement_id, user_id, person_id, as_title) values (p_id, auth.uid(), private.my_person(), v_title);
  end if;
  if private.ann_ready(p_id) then
    update public.announcements set status = 'published', published_at = now() where id = p_id;
  end if;
  perform private.audit('submit', 'announcement', p_id, jsonb_build_object('organization_id', v.organization_id));
  return (select status from public.announcements where id = p_id);
end $$;

create or replace function public.cg_ann_approve(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.announcements; v_title text;
begin
  select * into v from public.announcements where id = p_id;
  if not found or v.status <> 'pending' then raise exception 'Not found'; end if;
  v_title := private.ann_my_approval_title(p_id);
  if v_title is null then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.announcement_approvals where announcement_id = p_id and user_id = auth.uid()) then raise exception 'You already approved it'; end if;
  insert into public.announcement_approvals(announcement_id, user_id, person_id, as_title) values (p_id, auth.uid(), private.my_person(), v_title);
  if private.ann_ready(p_id) then
    update public.announcements set status = 'published', published_at = now(), updated_at = now() where id = p_id;
  end if;
  perform private.audit('approve', 'announcement', p_id, jsonb_build_object('organization_id', v.organization_id, 'as', v_title));
  return (select status from public.announcements where id = p_id);
end $$;

create or replace function public.cg_ann_reject(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.announcements;
begin
  select * into v from public.announcements where id = p_id;
  if not found or v.status <> 'pending' then raise exception 'Not found'; end if;
  if private.ann_my_approval_title(p_id) is null then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  delete from public.announcement_approvals where announcement_id = p_id;
  update public.announcements set status = 'rejected', reject_reason = btrim(p_reason), updated_at = now() where id = p_id;
  perform private.audit('reject', 'announcement', p_id, jsonb_build_object('organization_id', v.organization_id, 'reason', p_reason));
end $$;

-- Take a published announcement down (the writer, an approver of that level, or a level above).
create or replace function public.cg_ann_withdraw(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.announcements;
begin
  select * into v from public.announcements where id = p_id;
  if not found or v.status not in ('published','pending') then raise exception 'Not found'; end if;
  if not (v.author_user = auth.uid() or private.ann_my_approval_title(p_id) is not null or private.has_power_above(private.level_org(v.organization_id))) then
    raise exception 'Not allowed';
  end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.announcements set status = 'withdrawn', reject_reason = btrim(p_reason), updated_at = now() where id = p_id;
  perform private.audit('withdraw', 'announcement', p_id, jsonb_build_object('organization_id', v.organization_id, 'reason', p_reason));
end $$;

create or replace function public.cg_ann_list() returns table (
  id uuid, organization_id uuid, org_name text, org_kind public.org_kind, society_subtype text, title text, body text, status text,
  expires_on date, author text, mine boolean, reject_reason text, published_at timestamptz, updated_at timestamptz,
  approvals jsonb, needed text, i_can_approve boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.cg_is_admin() then raise exception 'Not allowed'; end if;
  return query
  select a.id, a.organization_id, o.name, o.kind, a.society_subtype, a.title, a.body, a.status, a.expires_on,
    coalesce((select pe.first_name || ' ' || pe.last_name from public.people pe where pe.id = a.author_person), '—'),
    a.author_user = auth.uid(), a.reject_reason, a.published_at, a.updated_at,
    coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(pe.first_name || ' ' || pe.last_name, '—'), 'as', ap.as_title, 'at', ap.approved_at))
              from public.announcement_approvals ap left join public.people pe on pe.id = ap.person_id where ap.announcement_id = a.id), '[]'),
    (select case lo.kind when 'church' then 'church' when 'zone' then 'zone' else 'both' end from public.organizations lo where lo.id = private.level_org(a.organization_id)),
    a.status = 'pending' and private.ann_my_approval_title(a.id) is not null
      and not exists (select 1 from public.announcement_approvals ap where ap.announcement_id = a.id and ap.user_id = auth.uid())
  from public.announcements a join public.organizations o on o.id = a.organization_id
  where private.ann_can_see(a.organization_id) and (a.status <> 'draft' or a.author_user = auth.uid())
  order by (a.status = 'pending') desc, a.updated_at desc
  limit 300;
end $$;

-- ---------- 7. Administrators: prayer and correction requests ----------
-- Prayer requests reach the Encargado and Suplente of the member's church; the Secretario local too unless the
-- member chose "only the Encargado".
create or replace function private.prayer_reader(p_church uuid, p_only_encargado boolean) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (select 1 from unnest(private.my_titles_at(p_church)) t
       where t in ('encargado','suplente') or (t = 'secretario' and not p_only_encargado))
$$;
grant execute on function private.prayer_reader(uuid, boolean) to authenticated;

create or replace function public.cg_prayer_inbox() returns table (
  id uuid, person_name text, church_name text, body text, only_encargado boolean, status text, testimony text, leader_note text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.id, pe.first_name || ' ' || pe.last_name, c.name, r.body, r.only_encargado, r.status, r.testimony, r.leader_note, r.created_at
  from public.prayer_requests r join public.people pe on pe.id = r.person_id join public.organizations c on c.id = r.church_id
  where private.prayer_reader(r.church_id, r.only_encargado)
  order by (r.status in ('open','praying')) desc, r.created_at desc limit 300
$$;

create or replace function public.cg_prayer_mark(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.prayer_requests;
begin
  select * into v from public.prayer_requests where id = p_id;
  if not found or not private.prayer_reader(v.church_id, v.only_encargado) then raise exception 'Not allowed'; end if;
  if p_status not in ('praying','closed') then raise exception 'Not allowed'; end if;
  update public.prayer_requests set status = case when status = 'answered' then status else p_status end,
    leader_note = coalesce(nullif(btrim(p_note), ''), leader_note), updated_at = now() where id = p_id;
end $$;

-- Corrections go to the people who keep the member records: administrators of that church and above.
create or replace function public.cg_correction_inbox() returns table (
  id uuid, person_id uuid, person_name text, church_id uuid, church_name text, message text, status text, note text, created_at timestamptz, handled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.id, r.person_id, pe.first_name || ' ' || pe.last_name, r.church_id, c.name, r.message, r.status, r.note, r.created_at, r.handled_at
  from public.correction_requests r join public.people pe on pe.id = r.person_id join public.organizations c on c.id = r.church_id
  where private.can_manage(r.church_id)
  order by (r.status = 'open') desc, r.created_at desc limit 300
$$;

create or replace function public.cg_correction_mark(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.correction_requests;
begin
  select * into v from public.correction_requests where id = p_id;
  if not found or not private.can_manage(v.church_id) then raise exception 'Not allowed'; end if;
  if p_status not in ('done','declined') then raise exception 'Not allowed'; end if;
  if p_status = 'declined' and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.correction_requests set status = p_status, note = nullif(btrim(p_note), ''), handled_by = auth.uid(), handled_at = now() where id = p_id;
  perform private.audit(p_status, 'correction', p_id, jsonb_build_object('organization_id', v.church_id, 'person', v.person_id, 'reason', p_note));
end $$;

-- Counts for the administrators' home and the bell.
create or replace function public.cg_admin_counts() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when not private.cg_is_admin() then '{}'::jsonb else jsonb_build_object(
    'to_approve', (select count(*) from public.announcements a where a.status = 'pending' and private.ann_my_approval_title(a.id) is not null
                     and not exists (select 1 from public.announcement_approvals ap where ap.announcement_id = a.id and ap.user_id = auth.uid())),
    'prayers', (select count(*) from public.prayer_requests r where r.status = 'open' and private.prayer_reader(r.church_id, r.only_encargado)),
    'corrections', (select count(*) from public.correction_requests r where r.status = 'open' and private.can_manage(r.church_id))) end
$$;

-- ---------- 8. Access to the functions ----------
revoke execute on function public.cg_context(), public.cg_me(), public.cg_announcements(), public.cg_prayer_submit(text, boolean),
  public.cg_my_prayers(), public.cg_prayer_answered(uuid, text), public.cg_correction_submit(text), public.cg_my_corrections(),
  public.cg_directory(uuid, text), public.cg_churches(), public.cg_members(uuid, text), public.cg_person_history(uuid), public.cg_level_summary(uuid),
  public.cg_ann_save(jsonb), public.cg_ann_submit(uuid), public.cg_ann_approve(uuid), public.cg_ann_reject(uuid, text), public.cg_ann_withdraw(uuid, text),
  public.cg_ann_list(), public.cg_prayer_inbox(), public.cg_prayer_mark(uuid, text, text), public.cg_correction_inbox(),
  public.cg_correction_mark(uuid, text, text), public.cg_admin_counts() from public, anon;
grant execute on function public.cg_context(), public.cg_me(), public.cg_announcements(), public.cg_prayer_submit(text, boolean),
  public.cg_my_prayers(), public.cg_prayer_answered(uuid, text), public.cg_correction_submit(text), public.cg_my_corrections(),
  public.cg_directory(uuid, text), public.cg_churches(), public.cg_members(uuid, text), public.cg_person_history(uuid), public.cg_level_summary(uuid),
  public.cg_ann_save(jsonb), public.cg_ann_submit(uuid), public.cg_ann_approve(uuid), public.cg_ann_reject(uuid, text), public.cg_ann_withdraw(uuid, text),
  public.cg_ann_list(), public.cg_prayer_inbox(), public.cg_prayer_mark(uuid, text, text), public.cg_correction_inbox(),
  public.cg_correction_mark(uuid, text, text), public.cg_admin_counts() to authenticated;
