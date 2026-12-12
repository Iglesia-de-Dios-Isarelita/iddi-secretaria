-- Release 3 — Services and activities (the parts that do not need the Obreros database):
-- services and sermons with attendance by group and Bible citations, meetings (one-time or repeating) with
-- attendance, baptisms and child presentations. The preacher is chosen from the church's people (or written in
-- for a visitor); the preaching calendar and Pedir a Obrero arrive with the Obreros database.

create or replace function private.pname(p uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$ select first_name || ' ' || last_name from public.people where id = p $$;

create table public.services (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  service_date date not null, service_time time,
  service_type text not null check (service_type in ('sabado','sabado_tarde','miercoles','viernes','domingo','juvenil','femenil','varonil','infantil','especial')),
  preacher_person uuid references public.people(id) on delete set null,
  preacher_name text,
  title text,
  topic text check (topic in ('profetico','evangelismo','puntos_de_fe','parabolas')),
  men int not null default 0 check (men >= 0), women int not null default 0 check (women >= 0),
  youth int not null default 0 check (youth >= 0), children int not null default 0 check (children >= 0),
  visitors int not null default 0 check (visitors >= 0),
  notes text, presentation_file uuid references public.files(id) on delete set null, presentation_link text,
  created_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index services_church_date on public.services(church_id, service_date desc);
create table public.service_citations (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id) on delete cascade,
  ord int not null, reference text not null check (char_length(reference) between 2 and 120), comment text
);
create index service_citations_service on public.service_citations(service_id, ord);

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  title text not null check (char_length(title) between 2 and 140),
  kind text not null default 'reunion' check (kind in ('reunion','directiva','sociedad','zona','nacional','otra')),
  first_date date not null, start_time time, place text,
  repeat text not null default 'none' check (repeat in ('none','weekly','biweekly','monthly')),
  until date, notes text,
  created_by uuid references auth.users(id), created_at timestamptz not null default now(), cancelled_at timestamptz
);
create table public.meeting_attendance (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  occurrence date not null,
  person_id uuid not null references public.people(id) on delete cascade,
  present boolean not null default true,
  primary key (meeting_id, occurrence, person_id)
);
create table public.meeting_notes (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  occurrence date not null, visitors int not null default 0 check (visitors >= 0), notes text,
  primary key (meeting_id, occurrence)
);

create table public.ceremonies (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('bautismo','presentacion')),
  ceremony_date date not null, person_id uuid not null references public.people(id) on delete cascade,
  officiant text, place text, parents text, notes text,
  certificate_code text,
  created_by uuid references auth.users(id), created_at timestamptz not null default now()
);
create index ceremonies_church on public.ceremonies(church_id, ceremony_date desc);

alter table public.services enable row level security;
alter table public.service_citations enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_attendance enable row level security;
alter table public.meeting_notes enable row level security;
alter table public.ceremonies enable row level security;
-- reads and writes only through the functions below

-- ---------- services ----------
create or replace function public.service_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_church uuid := (p ->> 'church_id')::uuid; v_old public.services; c jsonb; i int := 0;
begin
  if v_id is not null then
    select * into v_old from public.services where id = v_id;
    if not found then raise exception 'Not found'; end if;
    v_church := v_old.church_id;
  end if;
  if not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if nullif(p ->> 'service_date', '') is null then raise exception 'Choose the date'; end if;
  if (p ->> 'service_date')::date > current_date + 1 then raise exception 'Record a service after it happens'; end if;
  if nullif(p ->> 'preacher_person', '') is null and coalesce(btrim(p ->> 'preacher_name'), '') = '' then raise exception 'Choose who preached'; end if;
  if nullif(p ->> 'preacher_person', '') is not null and not exists (select 1 from public.people where id = (p ->> 'preacher_person')::uuid and private.can_read_person(id)) then raise exception 'Choose who preached'; end if;
  if jsonb_typeof(p -> 'citations') <> 'array' or jsonb_array_length(p -> 'citations') = 0 or coalesce(btrim(p -> 'citations' -> 0 ->> 'reference'), '') = '' then
    raise exception 'Enter at least the first Bible citation';
  end if;
  if v_id is null then
    insert into public.services(church_id, service_date, service_type, created_by) values (v_church, (p ->> 'service_date')::date, p ->> 'service_type', auth.uid()) returning id into v_id;
  end if;
  update public.services set service_date = (p ->> 'service_date')::date, service_time = nullif(p ->> 'service_time', '')::time,
    service_type = p ->> 'service_type', preacher_person = nullif(p ->> 'preacher_person', '')::uuid,
    preacher_name = case when nullif(p ->> 'preacher_person', '') is null then btrim(p ->> 'preacher_name') end,
    title = nullif(btrim(p ->> 'title'), ''), topic = nullif(p ->> 'topic', ''),
    men = coalesce(nullif(p ->> 'men', '')::int, 0), women = coalesce(nullif(p ->> 'women', '')::int, 0), youth = coalesce(nullif(p ->> 'youth', '')::int, 0),
    children = coalesce(nullif(p ->> 'children', '')::int, 0), visitors = coalesce(nullif(p ->> 'visitors', '')::int, 0),
    notes = nullif(btrim(p ->> 'notes'), ''), presentation_link = nullif(btrim(p ->> 'presentation_link'), ''),
    presentation_file = coalesce(nullif(p ->> 'presentation_file', '')::uuid, presentation_file), updated_at = now()
  where id = v_id;
  delete from public.service_citations where service_id = v_id;
  for c in select * from jsonb_array_elements(p -> 'citations') loop
    if coalesce(btrim(c ->> 'reference'), '') <> '' then
      i := i + 1;
      insert into public.service_citations(service_id, ord, reference, comment) values (v_id, i, btrim(c ->> 'reference'), nullif(btrim(c ->> 'comment'), ''));
    end if;
  end loop;
  perform private.audit(case when v_old.id is null then 'service_add' else 'service_update' end, 'organization', v_church, jsonb_build_object('service', v_id, 'date', p ->> 'service_date', 'reason', p ->> 'reason'));
  return v_id;
end $$;

create or replace function public.service_delete(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.services;
begin
  select * into s from public.services where id = p_id;
  if not found or not private.can_manage(s.church_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  delete from public.services where id = p_id;
  perform private.audit('service_delete', 'organization', s.church_id, jsonb_build_object('date', s.service_date, 'title', s.title, 'reason', p_reason));
end $$;

create or replace function public.services_list(p_org uuid, p_from date, p_to date) returns table (
  id uuid, church_id uuid, church text, service_date date, service_time time, service_type text, preacher_person uuid, preacher text, title text, topic text,
  men int, women int, youth int, children int, visitors int, total int, notes text, presentation_file uuid, presentation_link text, citations jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select s.id, s.church_id, c.name, s.service_date, s.service_time, s.service_type, s.preacher_person,
    coalesce(private.pname(s.preacher_person), s.preacher_name), s.title, s.topic, s.men, s.women, s.youth, s.children, s.visitors,
    s.men + s.women + s.youth + s.children + s.visitors, s.notes, s.presentation_file, s.presentation_link,
    coalesce((select jsonb_agg(jsonb_build_object('reference', sc.reference, 'comment', sc.comment) order by sc.ord) from public.service_citations sc where sc.service_id = s.id), '[]')
  from public.services s join public.organizations c on c.id = s.church_id
  where s.church_id in (select d from private.descendants(p_org) d) and s.service_date between p_from and p_to
  order by s.service_date desc, s.service_time desc nulls last;
end $$;

-- ---------- meetings ----------
create or replace function public.meeting_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := (p ->> 'organization_id')::uuid; v_old public.meetings;
begin
  if v_id is not null then select * into v_old from public.meetings where id = v_id; if not found then raise exception 'Not found'; end if; v_org := v_old.organization_id; end if;
  if not (private.can_manage(v_org) or exists (select 1 from private.society_orgs() s where s = v_org)) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'title'), '') = '' or nullif(p ->> 'first_date', '') is null then raise exception 'Enter the name and the date'; end if;
  if coalesce(p ->> 'repeat', 'none') <> 'none' and nullif(p ->> 'until', '') is not null and (p ->> 'until')::date < (p ->> 'first_date')::date then raise exception 'The end date is before the first date'; end if;
  if v_id is null then
    insert into public.meetings(organization_id, title, first_date, created_by) values (v_org, btrim(p ->> 'title'), (p ->> 'first_date')::date, auth.uid()) returning id into v_id;
  end if;
  update public.meetings set title = btrim(p ->> 'title'), kind = coalesce(nullif(p ->> 'kind', ''), 'reunion'), first_date = (p ->> 'first_date')::date,
    start_time = nullif(p ->> 'start_time', '')::time, place = nullif(btrim(p ->> 'place'), ''), repeat = coalesce(nullif(p ->> 'repeat', ''), 'none'),
    until = case when coalesce(p ->> 'repeat', 'none') = 'none' then null else nullif(p ->> 'until', '')::date end, notes = nullif(btrim(p ->> 'notes'), '')
  where id = v_id;
  perform private.audit(case when v_old.id is null then 'meeting_add' else 'meeting_update' end, 'organization', v_org, jsonb_build_object('meeting', v_id, 'title', p ->> 'title'));
  return v_id;
end $$;
create or replace function public.meeting_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.meetings;
begin
  select * into m from public.meetings where id = p_id;
  if not found or not (private.can_manage(m.organization_id) or exists (select 1 from private.society_orgs() s where s = m.organization_id)) then raise exception 'Not allowed'; end if;
  update public.meetings set cancelled_at = now() where id = p_id;
  perform private.audit('meeting_cancel', 'organization', m.organization_id, jsonb_build_object('meeting', p_id, 'title', m.title, 'reason', p_reason));
end $$;

-- every date a meeting happens between two dates (repeating ones expanded), with how many came
create or replace function public.meetings_list(p_org uuid, p_from date, p_to date) returns table (
  meeting_id uuid, occurrence date, title text, kind text, start_time time, place text, repeat text, until date, notes text,
  organization_id uuid, org_name text, present int, visitors int, can_edit boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (private.can_read_org(p_org) or exists (select 1 from private.society_orgs() s where s = p_org)) then raise exception 'Not allowed'; end if;
  return query
  with ms as (select m.* from public.meetings m where m.cancelled_at is null and (
      m.organization_id in (select d from private.descendants(p_org) d)
      or m.organization_id in (select a from private.ancestors(p_org) a))),
  occ as (
    select ms.id, g::date as d from ms cross join lateral generate_series(ms.first_date,
      least(coalesce(ms.until, p_to), p_to),
      case ms.repeat when 'weekly' then interval '7 days' when 'biweekly' then interval '14 days' when 'monthly' then interval '1 month' else interval '100 years' end) g
    where g::date between p_from and p_to)
  select ms.id, occ.d, ms.title, ms.kind, ms.start_time, ms.place, ms.repeat, ms.until, ms.notes, ms.organization_id, o.name,
    (select count(*)::int from public.meeting_attendance a where a.meeting_id = ms.id and a.occurrence = occ.d and a.present),
    coalesce((select n.visitors from public.meeting_notes n where n.meeting_id = ms.id and n.occurrence = occ.d), 0),
    private.can_manage(ms.organization_id) or exists (select 1 from private.society_orgs() s where s = ms.organization_id)
  from occ join ms on ms.id = occ.id join public.organizations o on o.id = ms.organization_id
  order by occ.d, ms.start_time nulls last;
end $$;

-- who may be marked present: the people of that place (a church and its societies), or for a zone/national meeting
-- the people holding positions there and below
create or replace function public.meeting_people(p_id uuid, p_occurrence date) returns table (person_id uuid, name text, church text, present boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.meetings; v_kind public.org_kind; v_church uuid;
begin
  select * into m from public.meetings where id = p_id;
  if not found or not (private.can_read_org(m.organization_id) or exists (select 1 from private.society_orgs() s where s = m.organization_id)) then raise exception 'Not allowed'; end if;
  select kind into v_kind from public.organizations where id = m.organization_id;
  if v_kind in ('church','society','department') then
    v_church := case when v_kind = 'church' then m.organization_id else (select parent_id from public.organizations where id = m.organization_id) end;
    return query select pe.id, pe.first_name || ' ' || pe.last_name, c.name, coalesce(a.present, false)
      from public.people pe join public.organizations c on c.id = pe.church_id
      left join public.meeting_attendance a on a.meeting_id = p_id and a.occurrence = p_occurrence and a.person_id = pe.id
      where pe.church_id = v_church and pe.status = 'active'
        and (v_kind = 'church' or exists (select 1 from public.memberships mm where mm.person_id = pe.id and mm.organization_id = m.organization_id) or a.person_id is not null)
      order by pe.last_name, pe.first_name;
  else
    return query select distinct on (pe.last_name, pe.first_name, pe.id) pe.id, pe.first_name || ' ' || pe.last_name, c.name, coalesce(a.present, false)
      from public.positions po join public.people pe on pe.id = po.person_id join public.organizations c on c.id = pe.church_id
      left join public.meeting_attendance a on a.meeting_id = p_id and a.occurrence = p_occurrence and a.person_id = pe.id
      where po.end_date is null and po.organization_id in (select d from private.descendants(m.organization_id) d)
        and po.title in ('encargado','suplente','secretario','tesorero','lider')
      order by pe.last_name, pe.first_name, pe.id;
  end if;
end $$;

create or replace function public.meeting_attendance_set(p_id uuid, p_occurrence date, p_present uuid[], p_visitors int, p_notes text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.meetings;
begin
  select * into m from public.meetings where id = p_id;
  if not found or not (private.can_manage(m.organization_id) or exists (select 1 from private.society_orgs() s where s = m.organization_id)) then raise exception 'Not allowed'; end if;
  if p_occurrence > current_date then raise exception 'Take attendance on the day or after'; end if;
  delete from public.meeting_attendance where meeting_id = p_id and occurrence = p_occurrence;
  insert into public.meeting_attendance(meeting_id, occurrence, person_id, present) select p_id, p_occurrence, x, true from unnest(coalesce(p_present, '{}')) x
    where exists (select 1 from public.people where id = x);
  insert into public.meeting_notes(meeting_id, occurrence, visitors, notes) values (p_id, p_occurrence, greatest(coalesce(p_visitors, 0), 0), nullif(btrim(p_notes), ''))
  on conflict (meeting_id, occurrence) do update set visitors = excluded.visitors, notes = excluded.notes;
  perform private.audit('meeting_attendance', 'organization', m.organization_id, jsonb_build_object('meeting', p_id, 'date', p_occurrence, 'present', coalesce(array_length(p_present, 1), 0)));
end $$;
create or replace function public.meeting_notes_get(p_id uuid, p_occurrence date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.meetings;
begin
  select * into m from public.meetings where id = p_id;
  if not found or not (private.can_read_org(m.organization_id) or exists (select 1 from private.society_orgs() s where s = m.organization_id)) then raise exception 'Not allowed'; end if;
  return (select jsonb_build_object('visitors', visitors, 'notes', notes) from public.meeting_notes where meeting_id = p_id and occurrence = p_occurrence);
end $$;

-- ---------- baptisms and child presentations (the certificate is added when signatures arrive) ----------
create or replace function public.ceremony_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_person uuid := (p ->> 'person_id')::uuid; v_church uuid; v_old public.ceremonies;
begin
  if v_id is not null then select * into v_old from public.ceremonies where id = v_id; if not found then raise exception 'Not found'; end if; v_person := v_old.person_id; end if;
  select church_id into v_church from public.people where id = v_person;
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if (p ->> 'kind') not in ('bautismo','presentacion') or nullif(p ->> 'ceremony_date', '') is null then raise exception 'Choose the kind and the date'; end if;
  if (p ->> 'ceremony_date')::date > current_date then raise exception 'Record it after it happens'; end if;
  if v_id is null then
    insert into public.ceremonies(church_id, kind, ceremony_date, person_id, created_by) values (v_church, p ->> 'kind', (p ->> 'ceremony_date')::date, v_person, auth.uid()) returning id into v_id;
  end if;
  update public.ceremonies set kind = p ->> 'kind', ceremony_date = (p ->> 'ceremony_date')::date, officiant = nullif(btrim(p ->> 'officiant'), ''),
    place = nullif(btrim(p ->> 'place'), ''), parents = nullif(btrim(p ->> 'parents'), ''), notes = nullif(btrim(p ->> 'notes'), '') where id = v_id;
  -- the member's record shows it too
  if p ->> 'kind' = 'bautismo' then
    update public.people set baptism_date = (p ->> 'ceremony_date')::date, baptism_place = coalesce(nullif(btrim(p ->> 'place'), ''), baptism_place) where id = v_person;
  else
    update public.people set presentation_date = (p ->> 'ceremony_date')::date where id = v_person;
  end if;
  perform private.audit(case when v_old.id is null then 'ceremony_add' else 'ceremony_update' end, 'person', v_person, jsonb_build_object('kind', p ->> 'kind', 'date', p ->> 'ceremony_date'));
  return v_id;
end $$;
create or replace function public.ceremonies_list(p_org uuid, p_year int) returns table (id uuid, kind text, ceremony_date date, person_id uuid, person text, church text,
  officiant text, place text, parents text, notes text, certificate_code text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select c.id, c.kind, c.ceremony_date, c.person_id, private.pname(c.person_id), o.name, c.officiant, c.place, c.parents, c.notes, c.certificate_code
  from public.ceremonies c join public.organizations o on o.id = c.church_id
  where c.church_id in (select d from private.descendants(p_org) d) and (p_year is null or extract(year from c.ceremony_date) = p_year)
  order by c.ceremony_date desc;
end $$;

-- the home page's "this week": services already recorded and the meetings of these seven days
create or replace function public.week_activity(p_church uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_read_org(p_church) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'meetings', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'date', occurrence, 'time', start_time, 'org', org_name, 'id', meeting_id)) from public.meetings_list(p_church, current_date, current_date + 7)), '[]'),
    'last_service', (select jsonb_build_object('date', service_date, 'title', title, 'preacher', preacher, 'total', total) from public.services_list(p_church, current_date - 14, current_date) limit 1));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.service_save(jsonb)','public.service_delete(uuid,text)','public.services_list(uuid,date,date)','public.meeting_save(jsonb)','public.meeting_cancel(uuid,text)',
    'public.meetings_list(uuid,date,date)','public.meeting_people(uuid,date)','public.meeting_attendance_set(uuid,date,uuid[],int,text)','public.meeting_notes_get(uuid,date)',
    'public.ceremony_save(jsonb)','public.ceremonies_list(uuid,int)','public.week_activity(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
