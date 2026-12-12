-- Release 7: societies set by each church, society officers (Encargado de sociedad names his own officers,
-- new Ayudante position), services with songs and roll call at the end, visitors, follow-ups routed to the
-- right society, day estimate, preacher scheduling with confirmation, member transfers, minutes, church story.

-- ---------- societies ----------
alter table public.organizations add column if not exists age_min int check (age_min between 0 and 120),
  add column if not exists age_max int check (age_max between 0 and 120),
  add column if not exists sex_rule text check (sex_rule in ('M','F'));
update public.organizations set age_min = 0, age_max = 12 where kind = 'society' and subtype = 'infantil' and age_min is null and age_max is null;
update public.organizations set age_min = 13, age_max = 29 where kind = 'society' and subtype = 'juvenil' and age_min is null and age_max is null;
update public.organizations set age_min = 30, sex_rule = 'F' where kind = 'society' and subtype = 'femenil' and age_min is null and sex_rule is null;
update public.organizations set age_min = 30, sex_rule = 'M' where kind = 'society' and subtype = 'varonil' and age_min is null and sex_rule is null;

create or replace function private.society_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.organization_id from public.positions p join public.organizations o on o.id = p.organization_id
  where private.church_domain() and p.person_id = private.my_person() and p.end_date is null
    and p.title in ('encargado','suplente','lider','secretario','ayudante') and o.kind in ('society','department')
$$;

create or replace function private.leads_society(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                 and p.organization_id = p_org and p.title in ('encargado','lider')) and private.church_domain()
$$;

create or replace function private.can_appoint(p_org uuid, p_title position_title) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_org public.organizations;
begin
  if private.is_master() then return true; end if;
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

-- The society a person of this age and sex belongs to in this church (the narrowest age range wins).
create or replace function private.society_for(p_church uuid, p_age int, p_sex text) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id from public.organizations o
  where o.parent_id = p_church and o.kind = 'society' and o.active and p_age is not null
    and (o.age_min is null or p_age >= o.age_min) and (o.age_max is null or p_age <= o.age_max)
    and (o.sex_rule is null or o.sex_rule = p_sex)
  order by (coalesce(o.age_max, 120) - coalesce(o.age_min, 0)), o.name limit 1
$$;

-- Add a society (e.g. Adolescentes) or change a society's name, ages and sex.
create or replace function public.society_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_church uuid := nullif(p ->> 'church_id', '')::uuid;
        v_min int := nullif(p ->> 'age_min', '')::int; v_max int := nullif(p ->> 'age_max', '')::int; v_sex text := nullif(p ->> 'sex_rule', '');
begin
  if v_id is not null then select parent_id into v_church from public.organizations where id = v_id and kind = 'society'; end if;
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Enter the name'; end if;
  if v_min is not null and v_max is not null and v_max < v_min then raise exception 'The highest age is below the lowest'; end if;
  if v_id is null then
    insert into public.organizations(kind, name, parent_id, subtype, age_min, age_max, sex_rule, active)
    values ('society', btrim(p ->> 'name'), v_church, coalesce(nullif(lower(btrim(p ->> 'subtype')), ''), lower(regexp_replace(btrim(p ->> 'name'), '[^A-Za-z]+', '', 'g'))), v_min, v_max, v_sex, true)
    returning id into v_id;
  else
    update public.organizations set name = btrim(p ->> 'name'), age_min = v_min, age_max = v_max, sex_rule = v_sex,
      active = coalesce((p ->> 'active')::boolean, active) where id = v_id;
  end if;
  perform private.audit('society_save', 'organization', v_church, jsonb_build_object('name', p ->> 'name', 'ages', concat(v_min, '-', v_max)));
  return v_id;
end $$;

-- ---------- services: songs, society services, who may record ----------
alter table public.services add column if not exists songs text check (songs is null or length(songs) <= 2000),
  add column if not exists society_id uuid references public.organizations(id);

create or replace function private.can_record_service(p_church uuid, p_society uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.can_manage(p_church) or (p_society is not null and p_society in (select private.society_orgs()))
$$;

create or replace function public.service_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_church uuid := (p ->> 'church_id')::uuid; v_soc uuid := nullif(p ->> 'society_id', '')::uuid;
        v_old public.services; c jsonb; i int := 0;
begin
  if v_id is not null then
    select * into v_old from public.services where id = v_id;
    if not found then raise exception 'Not found'; end if;
    v_church := v_old.church_id; v_soc := v_old.society_id;
  end if;
  if v_soc is not null and not exists (select 1 from public.organizations where id = v_soc and parent_id = v_church) then raise exception 'Not allowed'; end if;
  if not private.can_record_service(v_church, v_soc) then raise exception 'Not allowed'; end if;
  if nullif(p ->> 'service_date', '') is null then raise exception 'Choose the date'; end if;
  if (p ->> 'service_date')::date > current_date + 1 then raise exception 'Record a service after it happens'; end if;
  if nullif(p ->> 'preacher_person', '') is null and coalesce(btrim(p ->> 'preacher_name'), '') = '' then raise exception 'Choose who preached'; end if;
  if nullif(p ->> 'preacher_person', '') is not null and not exists (select 1 from public.people where id = (p ->> 'preacher_person')::uuid) then raise exception 'Choose who preached'; end if;
  if jsonb_typeof(p -> 'citations') <> 'array' or jsonb_array_length(p -> 'citations') = 0 or coalesce(btrim(p -> 'citations' -> 0 ->> 'reference'), '') = '' then
    raise exception 'Enter at least the first Bible citation';
  end if;
  if v_id is null then
    insert into public.services(church_id, society_id, service_date, service_type, created_by) values (v_church, v_soc, (p ->> 'service_date')::date, p ->> 'service_type', auth.uid()) returning id into v_id;
  end if;
  update public.services set service_date = (p ->> 'service_date')::date, service_time = nullif(p ->> 'service_time', '')::time,
    service_type = p ->> 'service_type', preacher_person = nullif(p ->> 'preacher_person', '')::uuid,
    preacher_name = case when nullif(p ->> 'preacher_person', '') is null then btrim(p ->> 'preacher_name') end,
    title = nullif(btrim(p ->> 'title'), ''), topic = nullif(p ->> 'topic', ''), songs = nullif(btrim(p ->> 'songs'), ''),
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

-- ---------- roll call, visitors, follow-up ----------
create table if not exists public.service_roll (
  service_id uuid not null references public.services(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  primary key (service_id, person_id));
create table if not exists public.service_roll_taken (
  service_id uuid primary key references public.services(id) on delete cascade,
  taken_by uuid default auth.uid(), taken_at timestamptz not null default now(), present int not null default 0, visitors int not null default 0);
create table if not exists public.visitors (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  first_name text not null check (length(btrim(first_name)) between 1 and 80),
  last_name text check (last_name is null or length(last_name) <= 80),
  age int check (age is null or age between 0 and 120),
  sex text check (sex in ('M','F')),
  phone text check (phone is null or length(phone) <= 40),
  invited_by text check (invited_by is null or length(invited_by) <= 120),
  notes text check (notes is null or length(notes) <= 1000),
  first_seen date not null default current_date, last_seen date not null default current_date, visits int not null default 1,
  person_id uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now());
create index if not exists visitors_church on public.visitors(church_id);
create table if not exists public.service_visitors (
  service_id uuid not null references public.services(id) on delete cascade,
  visitor_id uuid not null references public.visitors(id) on delete cascade,
  primary key (service_id, visitor_id));
create table if not exists public.followups (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  society_id uuid references public.organizations(id),
  kind text not null check (kind in ('visita','ausente')),
  visitor_id uuid references public.visitors(id) on delete cascade,
  person_id uuid references public.people(id) on delete cascade,
  status text not null default 'pendiente' check (status in ('pendiente','contactado','visitado','cerrado')),
  note text check (note is null or length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_person uuid,
  closed_at timestamptz,
  check ((visitor_id is null) <> (person_id is null)));
create unique index if not exists followups_one_open_person on public.followups(person_id) where status <> 'cerrado' and person_id is not null;
create unique index if not exists followups_one_open_visitor on public.followups(visitor_id) where status <> 'cerrado' and visitor_id is not null;
alter table public.service_roll enable row level security;
alter table public.service_roll_taken enable row level security;
alter table public.visitors enable row level security;
alter table public.service_visitors enable row level security;
alter table public.followups enable row level security;

create or replace function private.age_on(p_birth date, p_on date) returns int
language sql immutable as $$ select case when p_birth is null then null else extract(year from age(p_on, p_birth))::int end $$;

-- The people a roll call lists: the society's members for a society service, else every active member.
create or replace function private.roll_group(p_church uuid, p_society uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select pe.id from public.people pe where pe.church_id = p_church and pe.status = 'active'
    and (p_society is null or exists (select 1 from public.memberships m where m.person_id = pe.id and m.organization_id = p_society))
$$;

create or replace function private.person_society(p_person uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select m.organization_id from public.memberships m join public.organizations o on o.id = m.organization_id
      join public.people pe on pe.id = m.person_id where m.person_id = p_person and o.kind = 'society' and o.parent_id = pe.church_id order by o.age_min nulls last limit 1),
    (select private.society_for(pe.church_id, private.age_on(pe.birth_date, current_date), pe.sex) from public.people pe where pe.id = p_person))
$$;

create or replace function public.service_roll_get(p_service uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s public.services;
begin
  select * into s from public.services where id = p_service;
  if not found or not (private.can_read_org(s.church_id) or private.can_record_service(s.church_id, s.society_id)) then raise exception 'Not found'; end if;
  return jsonb_build_object(
    'taken', exists (select 1 from public.service_roll_taken k where k.service_id = p_service),
    'can_edit', private.can_record_service(s.church_id, s.society_id),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', pe.id, 'name', pe.first_name || ' ' || pe.last_name, 'sex', pe.sex,
        'age', private.age_on(pe.birth_date, s.service_date),
        'present', exists (select 1 from public.service_roll r where r.service_id = p_service and r.person_id = pe.id),
        'times', (select count(*) from public.service_roll r join public.services s2 on s2.id = r.service_id
                  where r.person_id = pe.id and s2.service_date > s.service_date - 90))
      order by (select count(*) from public.service_roll r join public.services s2 on s2.id = r.service_id where r.person_id = pe.id and s2.service_date > s.service_date - 90) desc, pe.last_name, pe.first_name)
      from public.people pe where pe.id in (select private.roll_group(s.church_id, s.society_id))
        or pe.id in (select person_id from public.service_roll where service_id = p_service)), '[]'),
    'visitors', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.first_name || coalesce(' ' || v.last_name, ''), 'age', v.age, 'sex', v.sex,
        'phone', v.phone, 'visits', v.visits) order by v.first_name)
      from public.visitors v join public.service_visitors sv on sv.visitor_id = v.id where sv.service_id = p_service), '[]'));
end $$;

create or replace function public.visitors_search(p_church uuid, p_q text)
returns table(id uuid, name text, age int, sex text, visits int, last_seen date)
language sql stable security definer set search_path = public, pg_temp as $$
  select v.id, v.first_name || coalesce(' ' || v.last_name, ''), v.age, v.sex, v.visits, v.last_seen from public.visitors v
  where v.church_id = p_church and v.person_id is null and length(btrim(coalesce(p_q, ''))) >= 2
    and (private.can_manage(p_church) or exists (select 1 from public.organizations o where o.parent_id = p_church and o.id in (select private.society_orgs())))
    and (v.first_name || ' ' || coalesce(v.last_name, '')) ilike '%' || btrim(p_q) || '%'
  order by v.last_seen desc limit 15
$$;

create or replace function public.service_roll_save(p_service uuid, p_present uuid[], p_visitors jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.services; v jsonb; v_vid uuid; v_age int; v_new int := 0; v_fu int := 0; v_rolls uuid[]; r record; v_soc uuid; v_n int;
begin
  select * into s from public.services where id = p_service;
  if not found or not private.can_record_service(s.church_id, s.society_id) then raise exception 'Not allowed'; end if;
  if s.service_date > current_date then raise exception 'Take attendance on the day or after'; end if;
  if exists (select 1 from unnest(coalesce(p_present, '{}')) x where not exists (select 1 from public.people pe where pe.id = x and pe.church_id = s.church_id)) then raise exception 'Not allowed'; end if;
  delete from public.service_roll where service_id = p_service;
  insert into public.service_roll(service_id, person_id) select p_service, x from unnest(coalesce(p_present, '{}')) x on conflict do nothing;
  delete from public.service_visitors where service_id = p_service;
  for v in select * from jsonb_array_elements(coalesce(p_visitors, '[]'::jsonb)) loop
    v_vid := nullif(v ->> 'id', '')::uuid;
    if v_vid is not null then
      if not exists (select 1 from public.visitors where id = v_vid and church_id = s.church_id) then raise exception 'Not allowed'; end if;
      update public.visitors set last_seen = greatest(last_seen, s.service_date),
        visits = (select count(distinct sv.service_id) + 1 from public.service_visitors sv where sv.visitor_id = v_vid) where id = v_vid;
    else
      if coalesce(btrim(v ->> 'first_name'), '') = '' then raise exception 'Enter the visitor''s name'; end if;
      v_age := nullif(v ->> 'age', '')::int;
      insert into public.visitors(church_id, first_name, last_name, age, sex, phone, invited_by, first_seen, last_seen)
      values (s.church_id, btrim(v ->> 'first_name'), nullif(btrim(v ->> 'last_name'), ''), v_age, nullif(v ->> 'sex', ''), nullif(btrim(v ->> 'phone'), ''),
              nullif(btrim(v ->> 'invited_by'), ''), s.service_date, s.service_date) returning id into v_vid;
      v_new := v_new + 1;
      insert into public.followups(church_id, society_id, kind, visitor_id)
      values (s.church_id, coalesce(private.society_for(s.church_id, v_age, nullif(v ->> 'sex', '')), s.society_id), 'visita', v_vid);
      v_fu := v_fu + 1;
    end if;
    insert into public.service_visitors(service_id, visitor_id) values (p_service, v_vid) on conflict do nothing;
  end loop;
  insert into public.service_roll_taken(service_id, present, visitors)
  values (p_service, coalesce(array_length(p_present, 1), 0), jsonb_array_length(coalesce(p_visitors, '[]'::jsonb)))
  on conflict (service_id) do update set taken_at = now(), taken_by = auth.uid(), present = excluded.present, visitors = excluded.visitors;
  -- members of this group who missed the last 3 services of the group that had a roll call
  select array_agg(id) into v_rolls from (select s2.id from public.services s2 join public.service_roll_taken k on k.service_id = s2.id
     where s2.church_id = s.church_id and s2.society_id is not distinct from s.society_id order by s2.service_date desc, s2.service_time desc nulls last limit 3) q;
  if coalesce(array_length(v_rolls, 1), 0) = 3 then
    for r in select pe.id, pe.joined_date, pe.created_at from public.people pe where pe.id in (select private.roll_group(s.church_id, s.society_id))
      and not exists (select 1 from public.service_roll x where x.person_id = pe.id and x.service_id = any (v_rolls))
      and not exists (select 1 from public.followups f where f.person_id = pe.id and f.status <> 'cerrado')
      and coalesce(pe.joined_date, pe.created_at::date) < (select min(service_date) from public.services where id = any (v_rolls)) loop
      v_soc := coalesce(s.society_id, private.person_society(r.id));
      insert into public.followups(church_id, society_id, kind, person_id) values (s.church_id, v_soc, 'ausente', r.id) on conflict do nothing;
      get diagnostics v_n = row_count; v_fu := v_fu + v_n;
    end loop;
  end if;
  perform private.audit('service_roll', 'organization', s.church_id, jsonb_build_object('date', s.service_date, 'present', coalesce(array_length(p_present, 1), 0), 'new_visitors', v_new));
  return jsonb_build_object('present', coalesce(array_length(p_present, 1), 0), 'new_visitors', v_new, 'followups', v_fu);
end $$;

create or replace function private.can_followup(p_church uuid, p_society uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.can_manage(p_church) or (p_society is not null and p_society in (select private.society_orgs()))
$$;

create or replace function public.followups_list(p_org uuid, p_open boolean default true)
returns table(id uuid, kind text, status text, name text, phone text, age int, sex text, visits int, society_id uuid, society text,
              church text, created_at timestamptz, updated_at timestamptz, updated_name text, note text, overdue boolean, person_id uuid, visitor_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.id, f.kind, f.status, coalesce(pe.first_name || ' ' || pe.last_name, v.first_name || coalesce(' ' || v.last_name, '')),
         coalesce(pe.phone, v.phone), coalesce(private.age_on(pe.birth_date, current_date), v.age), coalesce(pe.sex, v.sex), v.visits,
         f.society_id, so.name, c.name, f.created_at, f.updated_at, private.pname(f.updated_person), f.note,
         f.status = 'pendiente' and f.created_at < now() - interval '7 days', f.person_id, f.visitor_id
  from public.followups f join public.organizations c on c.id = f.church_id left join public.organizations so on so.id = f.society_id
  left join public.people pe on pe.id = f.person_id left join public.visitors v on v.id = f.visitor_id
  where (f.church_id in (select private.descendants(p_org)) or f.society_id = p_org)
    and private.can_followup(f.church_id, f.society_id)
    and (not p_open or f.status <> 'cerrado')
  order by (f.status = 'pendiente') desc, f.created_at desc limit 500
$$;

create or replace function public.followup_update(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.followups;
begin
  select * into f from public.followups where id = p_id;
  if not found or not private.can_followup(f.church_id, f.society_id) then raise exception 'Not allowed'; end if;
  if p_status not in ('pendiente','contactado','visitado','cerrado') then raise exception 'Not allowed'; end if;
  update public.followups set status = p_status, note = coalesce(nullif(btrim(p_note), ''), note), updated_at = now(), updated_person = private.my_person(),
    closed_at = case when p_status = 'cerrado' then now() end where id = p_id;
  perform private.audit('followup', 'organization', f.church_id, jsonb_build_object('status', p_status, 'reason', p_note));
end $$;

-- Summary for the Secretario and Encargado local: open follow-ups by society.
create or replace function public.followup_summary(p_church uuid)
returns table(society_id uuid, society text, pending int, contacted int, visited int, overdue int, new_visitors int)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.society_id, coalesce(so.name, 'Iglesia'),
    count(*) filter (where f.status = 'pendiente')::int, count(*) filter (where f.status = 'contactado')::int, count(*) filter (where f.status = 'visitado')::int,
    count(*) filter (where f.status = 'pendiente' and f.created_at < now() - interval '7 days')::int,
    count(*) filter (where f.kind = 'visita' and f.created_at > now() - interval '30 days')::int
  from public.followups f left join public.organizations so on so.id = f.society_id
  where f.church_id = p_church and f.status <> 'cerrado' and private.can_read_org(p_church)
  group by f.society_id, so.name order by 2
$$;

-- The day's estimate: different people in any roll call that day, plus visitors, beside the hand count.
create or replace function public.attendance_days(p_church uuid, p_days int default 12)
returns table(day date, counted int, in_rolls int, visitors int, services int)
language sql stable security definer set search_path = public, pg_temp as $$
  with d as (select distinct s.service_date from public.services s where s.church_id = p_church and s.service_date <= current_date
             order by s.service_date desc limit least(greatest(coalesce(p_days, 12), 1), 60))
  select d.service_date,
    coalesce((select max(s.men + s.women + s.youth + s.children + s.visitors) from public.services s where s.church_id = p_church and s.service_date = d.service_date and s.society_id is null), 0)::int,
    (select count(distinct r.person_id) from public.service_roll r join public.services s on s.id = r.service_id where s.church_id = p_church and s.service_date = d.service_date)::int,
    (select count(distinct sv.visitor_id) from public.service_visitors sv join public.services s on s.id = sv.service_id where s.church_id = p_church and s.service_date = d.service_date)::int,
    (select count(*) from public.services s where s.church_id = p_church and s.service_date = d.service_date)::int
  from d where private.can_read_org(p_church) or exists (select 1 from public.organizations o where o.parent_id = p_church and o.id in (select private.society_orgs()))
  order by d.service_date
$$;

drop function if exists public.services_list(uuid, date, date);
create or replace function public.services_list(p_org uuid, p_from date, p_to date)
returns table(id uuid, church_id uuid, church text, society_id uuid, society text, service_date date, service_time time, service_type text, preacher_person uuid, preacher text,
              title text, topic text, songs text, men int, women int, youth int, children int, visitors int, total int, notes text, presentation_file uuid, presentation_link text,
              citations jsonb, roll_taken boolean, roll_present int, roll_visitors int, can_edit boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (private.can_read_org(p_org) or p_org in (select private.society_orgs())) then raise exception 'Not allowed'; end if;
  return query select s.id, s.church_id, c.name, s.society_id, so.name, s.service_date, s.service_time, s.service_type, s.preacher_person,
    coalesce(private.pname(s.preacher_person), s.preacher_name), s.title, s.topic, s.songs, s.men, s.women, s.youth, s.children, s.visitors,
    s.men + s.women + s.youth + s.children + s.visitors, s.notes, s.presentation_file, s.presentation_link,
    coalesce((select jsonb_agg(jsonb_build_object('reference', sc.reference, 'comment', sc.comment) order by sc.ord) from public.service_citations sc where sc.service_id = s.id), '[]'),
    k.service_id is not null, coalesce(k.present, 0), coalesce(k.visitors, 0), private.can_record_service(s.church_id, s.society_id)
  from public.services s join public.organizations c on c.id = s.church_id left join public.organizations so on so.id = s.society_id
  left join public.service_roll_taken k on k.service_id = s.id
  where (s.church_id in (select d from private.descendants(p_org) d) or s.society_id = p_org)
    and (private.can_read_org(s.church_id) or s.society_id in (select private.society_orgs()))
    and s.service_date between p_from and p_to
  order by s.service_date desc, s.service_time desc nulls last;
end $$;

-- ---------- preacher scheduling ----------
alter table public.people add column if not exists preaches boolean not null default false;
create table if not exists public.person_notices (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  title text not null, body text, link text, created_at timestamptz not null default now(), read_at timestamptz);
create index if not exists person_notices_person on public.person_notices(person_id, created_at desc);
create table if not exists public.preaching_assignments (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  service_date date not null, service_time time, service_type text not null default 'sabado',
  preacher_person uuid not null references public.people(id) on delete cascade,
  status text not null default 'pendiente' check (status in ('pendiente','confirmado','rechazado','cancelado')),
  note text check (note is null or length(note) <= 1000),
  answer_note text check (answer_note is null or length(answer_note) <= 1000),
  requested_person uuid, created_at timestamptz not null default now(), answered_at timestamptz, cancel_reason text);
create index if not exists preaching_church_date on public.preaching_assignments(church_id, service_date);
create table if not exists public.preacher_unavailable (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  from_date date not null, to_date date not null, note text check (note is null or length(note) <= 300),
  check (to_date >= from_date));
alter table public.person_notices enable row level security;
alter table public.preaching_assignments enable row level security;
alter table public.preacher_unavailable enable row level security;

create or replace function private.notify_person(p_person uuid, p_title text, p_body text, p_link text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.person_notices(person_id, title, body, link) values (p_person, left(p_title, 200), left(p_body, 1000), p_link)
$$;

create or replace function public.person_set_preaches(p_person uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid;
begin
  select church_id into v_church from public.people where id = p_person;
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  update public.people set preaches = coalesce(p_on, false) where id = p_person;
  perform private.audit('preaches', 'person', p_person, jsonb_build_object('on', p_on));
end $$;

-- Preachers a church can schedule: those marked "predica" in its own zone (until the Obreros list exists).
create or replace function public.preachers_list(p_church uuid, p_date date default null)
returns table(id uuid, name text, church text, own boolean, busy text, unavailable boolean, upcoming int)
language sql stable security definer set search_path = public, pg_temp as $$
  select pe.id, pe.first_name || ' ' || pe.last_name, c.name, pe.church_id = p_church,
    (select string_agg(c2.name, ', ') from public.preaching_assignments a join public.organizations c2 on c2.id = a.church_id
      where a.preacher_person = pe.id and a.service_date = p_date and a.status in ('pendiente','confirmado')),
    p_date is not null and exists (select 1 from public.preacher_unavailable u where u.person_id = pe.id and p_date between u.from_date and u.to_date),
    (select count(*) from public.preaching_assignments a where a.preacher_person = pe.id and a.service_date >= current_date and a.status in ('pendiente','confirmado'))::int
  from public.people pe join public.organizations c on c.id = pe.church_id
  where pe.preaches and pe.status = 'active' and private.can_manage(p_church)
    and c.parent_id = (select parent_id from public.organizations where id = p_church)
  order by (pe.church_id = p_church) desc, pe.last_name, pe.first_name
$$;

create or replace function public.preaching_list(p_org uuid, p_from date, p_to date)
returns table(id uuid, church_id uuid, church text, service_date date, service_time time, service_type text, preacher_person uuid, preacher text, preacher_church text,
              status text, note text, answer_note text, requested_name text, created_at timestamptz, answered_at timestamptz, can_edit boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.church_id, c.name, a.service_date, a.service_time, a.service_type, a.preacher_person, pe.first_name || ' ' || pe.last_name, pc.name,
    a.status, a.note, a.answer_note, private.pname(a.requested_person), a.created_at, a.answered_at, private.can_manage(a.church_id)
  from public.preaching_assignments a join public.organizations c on c.id = a.church_id join public.people pe on pe.id = a.preacher_person
  join public.organizations pc on pc.id = pe.church_id
  where a.church_id in (select private.descendants(p_org)) and private.can_read_org(p_org) and a.service_date between p_from and p_to
  order by a.service_date, a.service_time nulls last
$$;

create or replace function public.preaching_assign(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid := (p ->> 'church_id')::uuid; v_person uuid := (p ->> 'preacher_person')::uuid; v_date date := (p ->> 'service_date')::date;
        v_type text := coalesce(nullif(p ->> 'service_type', ''), 'sabado'); v_id uuid; v_cname text;
begin
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if v_date is null or v_date < current_date then raise exception 'Choose a date from today on'; end if;
  if not exists (select 1 from public.people pe join public.organizations c on c.id = pe.church_id where pe.id = v_person and pe.preaches and pe.status = 'active'
                 and c.parent_id = (select parent_id from public.organizations where id = v_church)) then raise exception 'Choose who will preach'; end if;
  if exists (select 1 from public.preaching_assignments a where a.preacher_person = v_person and a.service_date = v_date and a.status in ('pendiente','confirmado')) then
    raise exception 'This preacher already has a preaching that day'; end if;
  if exists (select 1 from public.preacher_unavailable u where u.person_id = v_person and v_date between u.from_date and u.to_date) then
    raise exception 'This preacher is not available that day'; end if;
  if exists (select 1 from public.preaching_assignments a where a.church_id = v_church and a.service_date = v_date and a.service_type = v_type
             and a.service_time is not distinct from nullif(p ->> 'service_time', '')::time and a.status in ('pendiente','confirmado')) then
    raise exception 'That service already has a preacher'; end if;
  insert into public.preaching_assignments(church_id, service_date, service_time, service_type, preacher_person, note, requested_person)
  values (v_church, v_date, nullif(p ->> 'service_time', '')::time, v_type, v_person, nullif(btrim(p ->> 'note'), ''), private.my_person()) returning id into v_id;
  select name into v_cname from public.organizations where id = v_church;
  perform private.notify_person(v_person, 'Le piden predicar en ' || v_cname, to_char(v_date, 'DD/MM/YYYY') || coalesce(' · ' || nullif(btrim(p ->> 'note'), ''), '') || '. Confirme o rechace en Mis predicaciones.', '#/mis-predicaciones');
  perform private.audit('preaching_assign', 'organization', v_church, jsonb_build_object('date', v_date, 'preacher', private.pname(v_person)));
  return v_id;
end $$;

create or replace function public.preaching_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.preaching_assignments;
begin
  select * into a from public.preaching_assignments where id = p_id and status in ('pendiente','confirmado');
  if not found or not private.can_manage(a.church_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.preaching_assignments set status = 'cancelado', cancel_reason = btrim(p_reason) where id = p_id;
  perform private.notify_person(a.preacher_person, 'Predicación cancelada: ' || to_char(a.service_date, 'DD/MM/YYYY'), btrim(p_reason), '#/mis-predicaciones');
  perform private.audit('preaching_cancel', 'organization', a.church_id, jsonb_build_object('date', a.service_date, 'reason', p_reason));
end $$;

create or replace function public.my_preaching()
returns table(id uuid, church text, service_date date, service_time time, service_type text, status text, note text, answer_note text, requested_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, c.name, a.service_date, a.service_time, a.service_type, a.status, a.note, a.answer_note, private.pname(a.requested_person)
  from public.preaching_assignments a join public.organizations c on c.id = a.church_id
  where a.preacher_person = private.my_person() and a.service_date >= current_date - 60
  order by a.service_date
$$;

create or replace function public.preaching_answer(p_id uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.preaching_assignments;
begin
  select * into a from public.preaching_assignments where id = p_id;
  if not found or a.preacher_person is distinct from private.my_person() then raise exception 'Not allowed'; end if;
  if a.status <> 'pendiente' and not (a.status = 'confirmado' and not p_accept) then raise exception 'This request was already answered'; end if;
  if not p_accept and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.preaching_assignments set status = case when p_accept then 'confirmado' else 'rechazado' end, answer_note = nullif(btrim(p_note), ''), answered_at = now() where id = p_id;
  insert into public.notifications(organization_id, title, body)
  values (a.church_id, 'Predicación ' || case when p_accept then 'confirmada' else 'rechazada' end || ': ' || private.pname(a.preacher_person),
          to_char(a.service_date, 'DD/MM/YYYY') || coalesce(' · ' || nullif(btrim(p_note), ''), ''));
end $$;

create or replace function public.my_unavailable() returns table(id uuid, from_date date, to_date date, note text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.from_date, u.to_date, u.note from public.preacher_unavailable u where u.person_id = private.my_person() and u.to_date >= current_date order by u.from_date
$$;
create or replace function public.unavailable_add(p_from date, p_to date, p_note text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if private.my_person() is null then raise exception 'Not allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Check the dates'; end if;
  insert into public.preacher_unavailable(person_id, from_date, to_date, note) values (private.my_person(), p_from, p_to, nullif(btrim(p_note), '')) returning id into v_id;
  return v_id;
end $$;
create or replace function public.unavailable_remove(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.preacher_unavailable where id = p_id and person_id = private.my_person()
$$;

create or replace function public.my_notices() returns table(id uuid, title text, body text, link text, created_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select n.id, n.title, n.body, n.link, n.created_at, n.read_at from public.person_notices n where n.person_id = private.my_person() order by n.created_at desc limit 50
$$;
create or replace function public.my_notices_read() returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.person_notices set read_at = now() where person_id = private.my_person() and read_at is null
$$;

-- ---------- member transfers ----------
create table if not exists public.member_transfers (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  from_church uuid not null references public.organizations(id), to_church uuid not null references public.organizations(id),
  status text not null default 'pendiente' check (status in ('pendiente','aceptado','rechazado','cancelado')),
  note text check (note is null or length(note) <= 1000), requested_by uuid default auth.uid(), requested_person uuid,
  requested_at timestamptz not null default now(), decided_person uuid, decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 1000));
create unique index if not exists member_transfers_one_open on public.member_transfers(person_id) where status = 'pendiente';
alter table public.member_transfers enable row level security;

create or replace function public.transfer_request(p_person uuid, p_to uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare pe public.people; v_id uuid;
begin
  select * into pe from public.people where id = p_person;
  if not found or not private.can_manage(pe.church_id) then raise exception 'Not allowed'; end if;
  if pe.status <> 'active' then raise exception 'Only active members can be transferred'; end if;
  if p_to is null or p_to = pe.church_id or not exists (select 1 from public.organizations where id = p_to and kind = 'church' and active) then raise exception 'Choose the church that receives the member'; end if;
  if exists (select 1 from public.member_transfers where person_id = p_person and status = 'pendiente') then raise exception 'This member already has a transfer waiting'; end if;
  insert into public.member_transfers(person_id, from_church, to_church, note, requested_person)
  values (p_person, pe.church_id, p_to, nullif(btrim(p_note), ''), private.my_person()) returning id into v_id;
  insert into public.notifications(organization_id, title, body)
  values (p_to, 'Traslado de miembro: ' || pe.first_name || ' ' || pe.last_name, 'Desde ' || (select name from public.organizations where id = pe.church_id) || '. Acéptelo en Personas › Traslados.');
  perform private.audit('transfer_request', 'person', p_person, jsonb_build_object('to', (select name from public.organizations where id = p_to), 'reason', p_note));
  return v_id;
end $$;

create or replace function public.transfer_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare tr public.member_transfers;
begin
  select * into tr from public.member_transfers where id = p_id and status = 'pendiente';
  if not found or not private.can_manage(tr.from_church) then raise exception 'Not allowed'; end if;
  update public.member_transfers set status = 'cancelado', decided_person = private.my_person(), decided_at = now(), decision_note = nullif(btrim(p_reason), '') where id = p_id;
  perform private.audit('transfer_cancel', 'person', tr.person_id, jsonb_build_object('organization_id', tr.from_church, 'reason', p_reason));
end $$;

create or replace function public.transfer_decide(p_id uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare tr public.member_transfers; v_from text; v_to text;
begin
  select * into tr from public.member_transfers where id = p_id and status = 'pendiente';
  if not found or not private.can_manage(tr.to_church) then raise exception 'Not allowed'; end if;
  if not p_accept and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  select name into v_from from public.organizations where id = tr.from_church;
  select name into v_to from public.organizations where id = tr.to_church;
  update public.member_transfers set status = case when p_accept then 'aceptado' else 'rechazado' end, decided_person = private.my_person(), decided_at = now(),
    decision_note = nullif(btrim(p_note), '') where id = p_id;
  if p_accept then
    delete from public.memberships m where m.person_id = tr.person_id and m.organization_id in (select private.descendants(tr.from_church));
    update public.positions set end_date = current_date, end_reason = 'Traslado a ' || v_to
      where person_id = tr.person_id and end_date is null and organization_id in (select private.descendants(tr.from_church));
    update public.people set church_id = tr.to_church, family_id = null, family_role = null, came_from = coalesce(nullif(came_from, ''), v_from),
      joined_date = current_date, updated_at = now() where id = tr.person_id;
    perform private.audit('transfer_out', 'person', tr.person_id, jsonb_build_object('organization_id', tr.from_church, 'to', v_to));
    perform private.audit('transfer_in', 'person', tr.person_id, jsonb_build_object('organization_id', tr.to_church, 'from', v_from));
  else
    perform private.audit('transfer_reject', 'person', tr.person_id, jsonb_build_object('organization_id', tr.from_church, 'reason', p_note));
  end if;
  insert into public.notifications(organization_id, title, body)
  values (tr.from_church, 'Traslado ' || case when p_accept then 'aceptado' else 'no aceptado' end || ': ' || private.pname(tr.person_id), coalesce(nullif(btrim(p_note), ''), v_to));
end $$;

create or replace function public.transfers_list(p_org uuid)
returns table(id uuid, person_id uuid, person text, birth_date date, baptism_date date, from_church uuid, from_name text, to_church uuid, to_name text, status text,
              note text, requested_at timestamptz, requested_name text, decided_at timestamptz, decided_name text, decision_note text, can_decide boolean, can_cancel boolean, direction text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.person_id, pe.first_name || ' ' || pe.last_name, pe.birth_date, pe.baptism_date, t.from_church, f.name, t.to_church, o.name, t.status, t.note, t.requested_at,
         private.pname(t.requested_person), t.decided_at, private.pname(t.decided_person), t.decision_note,
         t.status = 'pendiente' and private.can_manage(t.to_church), t.status = 'pendiente' and private.can_manage(t.from_church),
         case when t.to_church in (select private.descendants(p_org)) then 'in' else 'out' end
  from public.member_transfers t join public.people pe on pe.id = t.person_id
  join public.organizations f on f.id = t.from_church join public.organizations o on o.id = t.to_church
  where private.can_read_org(p_org) and (t.from_church in (select private.descendants(p_org)) or t.to_church in (select private.descendants(p_org)))
  order by (t.status = 'pendiente') desc, t.requested_at desc limit 300
$$;

create or replace function public.churches_all() returns table(id uuid, name text, zone text, country text)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.name, z.name, n.name from public.organizations o left join public.organizations z on z.id = o.parent_id left join public.organizations n on n.id = z.parent_id
  where o.kind = 'church' and o.active and private.has_any_position() order by n.name, z.name, o.name
$$;

do $$
declare f text;
begin
  foreach f in array array['public.society_save(jsonb)','public.service_save(jsonb)','public.service_roll_get(uuid)','public.visitors_search(uuid,text)',
    'public.service_roll_save(uuid,uuid[],jsonb)','public.followups_list(uuid,boolean)','public.followup_update(uuid,text,text)','public.followup_summary(uuid)',
    'public.attendance_days(uuid,int)','public.services_list(uuid,date,date)','public.person_set_preaches(uuid,boolean)','public.preachers_list(uuid,date)',
    'public.preaching_list(uuid,date,date)','public.preaching_assign(jsonb)','public.preaching_cancel(uuid,text)','public.my_preaching()','public.preaching_answer(uuid,boolean,text)',
    'public.my_unavailable()','public.unavailable_add(date,date,text)','public.unavailable_remove(uuid)','public.my_notices()','public.my_notices_read()',
    'public.transfer_request(uuid,uuid,text)','public.transfer_cancel(uuid,text)','public.transfer_decide(uuid,boolean,text)','public.transfers_list(uuid)','public.churches_all()'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  foreach f in array array['private.leads_society(uuid)','private.society_for(uuid,int,text)','private.can_record_service(uuid,uuid)','private.roll_group(uuid,uuid)',
    'private.person_society(uuid)','private.can_followup(uuid,uuid)','private.notify_person(uuid,text,text,text)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
  end loop;
end $$;
