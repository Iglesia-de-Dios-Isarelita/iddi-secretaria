-- 1. Fiestas: the national (or international) administration names its main holidays with their dates. 90 days before
--    each one opens, churches and zones see a board of obreros who preach: free, taken or away on each day. A church
--    asks for a ministro from that board through Pedir a Obrero (public.preacher_requests, built in Obreros' chat);
--    booking still goes through preacher_request_assign, which never books a preacher twice on one day.
-- 2. Historia de la iglesia: a timeline of each church. The Secretario or Encargado adds events (founding, building,
--    anniversaries, visits); the app adds milestones by itself (each Encargado, baptisms per year, marriages).

-- ---------- 1. Fiestas ----------
create table if not exists public.holiday_seasons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),   -- a country (national) or the international administration
  name text not null check (length(btrim(name)) between 2 and 80),
  start_date date not null, end_date date not null, check (end_date >= start_date and end_date - start_date <= 21),
  opens_days int not null default 90 check (opens_days between 14 and 180),
  note text check (note is null or length(note) <= 500),
  active boolean not null default true,
  created_by uuid references auth.users(id), created_at timestamptz not null default now()
);
create index if not exists holiday_seasons_org on public.holiday_seasons(organization_id, start_date);
alter table public.holiday_seasons enable row level security;
alter table public.preacher_requests add column if not exists holiday_id uuid references public.holiday_seasons(id);
alter table public.preacher_requests add column if not exists preferred_person uuid references public.people(id);

-- the countries whose holidays a place follows: its own country and the international administration above it
create or replace function private.holiday_orgs(p_org uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select a from private.ancestors(p_org) a join public.organizations o on o.id = a where o.kind in ('national','international')
$$;

create or replace function public.holiday_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'organization_id', '')::uuid; v_row public.holiday_seasons;
  v_from date := nullif(p ->> 'start_date', '')::date; v_to date := nullif(p ->> 'end_date', '')::date;
begin
  if v_id is not null then
    select * into v_row from public.holiday_seasons where id = v_id;
    if not found then raise exception 'Not found'; end if;
    v_org := v_row.organization_id;
  end if;
  if not exists (select 1 from public.organizations where id = v_org and kind in ('national','international') and active) then raise exception 'Choose the country'; end if;
  if not private.can_manage(v_org) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Enter the name'; end if;
  if v_from is null or v_to is null or v_to < v_from then raise exception 'Check the dates'; end if;
  if v_to - v_from > 21 then raise exception 'A holiday lasts at most three weeks'; end if;
  if v_id is null then
    insert into public.holiday_seasons(organization_id, name, start_date, end_date, opens_days, note, created_by)
    values (v_org, btrim(p ->> 'name'), v_from, v_to, coalesce(nullif(p ->> 'opens_days', '')::int, 90), nullif(btrim(p ->> 'note'), ''), auth.uid()) returning id into v_id;
    perform private.audit('create', 'holiday', v_id, p);
  else
    update public.holiday_seasons set name = btrim(p ->> 'name'), start_date = v_from, end_date = v_to,
      opens_days = coalesce(nullif(p ->> 'opens_days', '')::int, opens_days), note = nullif(btrim(p ->> 'note'), ''),
      active = coalesce((p ->> 'active')::boolean, active) where id = v_id;
    perform private.audit('update', 'holiday', v_id, p);
  end if;
  return v_id;
end $$;

-- the holidays a place sees: upcoming and the last month's; 'open' when the board can be seen
create or replace function public.holidays_list(p_org uuid) returns table (id uuid, organization_id uuid, country text, name text, start_date date, end_date date,
  opens_days int, opens_on date, is_open boolean, days_left int, note text, active boolean, can_edit boolean, asked int, booked int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select h.id, h.organization_id, o.name, h.name, h.start_date, h.end_date, h.opens_days, h.start_date - h.opens_days,
    current_date >= h.start_date - h.opens_days, h.start_date - current_date, h.note, h.active, private.can_manage(h.organization_id),
    (select count(*)::int from public.preacher_requests r where r.holiday_id = h.id and r.status in ('open','assigned') and r.church_id in (select d from private.descendants(p_org) d)),
    (select count(*)::int from public.preacher_requests r where r.holiday_id = h.id and r.status = 'assigned' and r.church_id in (select d from private.descendants(p_org) d))
  from public.holiday_seasons h join public.organizations o on o.id = h.organization_id
  where (h.organization_id in (select private.holiday_orgs(p_org)) or h.organization_id in (select d from private.descendants(p_org) d))
    and h.end_date >= current_date - 30 and (h.active or private.can_manage(h.organization_id))
  order by h.start_date;
end $$;

-- the board: every active obrero who preaches in the holiday's country, and each day: free, taken or away.
-- Where he preaches is shown only to the zone or country that books him (and to his own church).
create or replace function public.holiday_board(p_holiday uuid, p_org uuid) returns table (person_id uuid, name text, rank public.obrero_rank, church text, zone text,
  near int, days jsonb, free_days int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare h public.holiday_seasons; v_zone uuid := private.org_up(p_org, 'zone');
begin
  select * into h from public.holiday_seasons where id = p_holiday and active;
  if not found or not private.can_read_org(p_org) or h.organization_id not in (select private.holiday_orgs(p_org)) then raise exception 'Not allowed'; end if;
  if current_date < h.start_date - h.opens_days and not private.can_manage(h.organization_id) then raise exception 'The board opens later'; end if;
  return query
  with ob as (
    select o.person_id, pe.first_name || ' ' || pe.last_name as nm, o.rank, c.id as cid, c.name as cname, z.id as zid, z.name as zname
    from public.obreros o join public.people pe on pe.id = o.person_id join public.organizations c on c.id = pe.church_id
      left join public.organizations z on z.id = private.org_up(c.id, 'zone')
    where o.status = 'active' and pe.status = 'active' and pe.preaches and h.organization_id in (select private.ancestors(c.id))),
  d as (select g::date as day from generate_series(h.start_date, h.end_date, interval '1 day') g),
  cell as (
    select ob.person_id, d.day,
      (select c2.name from public.preaching_assignments a join public.organizations c2 on c2.id = a.church_id
        where a.preacher_person = ob.person_id and a.service_date = d.day and a.status in ('pendiente','confirmado') limit 1) as at_church,
      (select a.church_id from public.preaching_assignments a
        where a.preacher_person = ob.person_id and a.service_date = d.day and a.status in ('pendiente','confirmado') limit 1) as at_id,
      exists (select 1 from public.preacher_unavailable u where u.person_id = ob.person_id and d.day between u.from_date and u.to_date) as away
    from ob cross join d)
  select ob.person_id, ob.nm, ob.rank, ob.cname, ob.zname,
    case when ob.zid is not distinct from v_zone then 0 else 1 end,
    jsonb_agg(jsonb_build_object('day', cell.day,
      'state', case when cell.away then 'away' when cell.at_id is not null then 'taken' else 'free' end,
      'at', case when cell.at_id is not null and (private.zone_admin_for(cell.at_id) or private.can_manage(cell.at_id) or private.can_manage(ob.cid)) then cell.at_church end)
      order by cell.day),
    count(*) filter (where not cell.away and cell.at_id is null)::int
  from ob join cell on cell.person_id = ob.person_id
  group by ob.person_id, ob.nm, ob.rank, ob.cname, ob.zname, ob.zid
  order by 6, 8 desc, ob.nm;
end $$;

-- a church asks for a preacher for a holiday day, optionally naming who it would like; the zone (or country) decides
create or replace function public.holiday_request(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_h public.holiday_seasons; v_date date := nullif(p ->> 'service_date', '')::date; v_pref uuid := nullif(p ->> 'preferred_person', '')::uuid; v_id uuid; v_note text;
begin
  select * into v_h from public.holiday_seasons where id = nullif(p ->> 'holiday_id', '')::uuid and active;
  if not found or v_h.organization_id not in (select private.holiday_orgs(nullif(p ->> 'church_id', '')::uuid)) then raise exception 'Choose the holiday'; end if;
  if current_date < v_h.start_date - v_h.opens_days then raise exception 'The board opens later'; end if;
  if v_date is null or v_date not between v_h.start_date and v_h.end_date then raise exception 'Choose a day of the holiday'; end if;
  if v_pref is not null and not exists (select 1 from public.obreros o join public.people pe on pe.id = o.person_id where o.person_id = v_pref and o.status = 'active' and pe.preaches) then
    raise exception 'Choose who will preach';
  end if;
  v_note := concat_ws(' · ', v_h.name, case when v_pref is not null then 'Prefieren a ' || private.pname(v_pref) end, nullif(btrim(p ->> 'note'), ''));
  v_id := public.preacher_request_create(jsonb_build_object('church_id', p ->> 'church_id', 'service_date', v_date, 'service_time', p ->> 'service_time',
            'service_type', coalesce(nullif(p ->> 'service_type', ''), 'especial'), 'min_rank', p ->> 'min_rank', 'note', left(v_note, 500)));
  update public.preacher_requests set holiday_id = v_h.id, preferred_person = v_pref where id = v_id;
  return v_id;
end $$;

-- ---------- 2. Historia de la iglesia ----------
create table if not exists public.church_events (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  event_date date not null, date_precision text not null default 'day' check (date_precision in ('day','month','year')),
  kind text not null default 'otro' check (kind in ('fundacion','edificio','aniversario','visita','evento','otro')),
  title text not null check (length(btrim(title)) between 2 and 120),
  body text check (body is null or length(body) <= 3000),
  link text check (link is null or link ~ '^https://'),            -- a Google Drive album or file
  is_public boolean not null default false,
  removed_at timestamptz, removed_reason text,
  created_by uuid references auth.users(id), created_name text, created_at timestamptz not null default now()
);
create index if not exists church_events_church on public.church_events(church_id, event_date);
alter table public.church_events enable row level security;

create or replace function public.church_event_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_church uuid := nullif(p ->> 'church_id', '')::uuid; v_row public.church_events; v_link text := nullif(btrim(p ->> 'link'), '');
begin
  if v_id is not null then
    select * into v_row from public.church_events where id = v_id and removed_at is null;
    if not found then raise exception 'Not found'; end if;
    v_church := v_row.church_id;
  end if;
  if not exists (select 1 from public.organizations where id = v_church and kind = 'church') then raise exception 'Choose the church'; end if;
  if not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'title'), '') = '' then raise exception 'Enter the title'; end if;
  if nullif(p ->> 'event_date', '') is null or (p ->> 'event_date')::date > current_date + 366 then raise exception 'Check the dates'; end if;
  if v_link is not null and v_link !~ '^https://' then raise exception 'The link must start with https://'; end if;
  if v_id is null then
    insert into public.church_events(church_id, event_date, date_precision, kind, title, body, link, is_public, created_by, created_name)
    values (v_church, (p ->> 'event_date')::date, coalesce(nullif(p ->> 'date_precision', ''), 'day'), coalesce(nullif(p ->> 'kind', ''), 'otro'),
            btrim(p ->> 'title'), nullif(btrim(p ->> 'body'), ''), v_link, coalesce((p ->> 'is_public')::boolean, false), auth.uid(), private.my_name())
    returning id into v_id;
    perform private.audit('create', 'church_event', v_id, jsonb_build_object('organization_id', v_church, 'title', p ->> 'title'));
  else
    update public.church_events set event_date = (p ->> 'event_date')::date, date_precision = coalesce(nullif(p ->> 'date_precision', ''), date_precision),
      kind = coalesce(nullif(p ->> 'kind', ''), kind), title = btrim(p ->> 'title'), body = nullif(btrim(p ->> 'body'), ''), link = v_link,
      is_public = coalesce((p ->> 'is_public')::boolean, is_public) where id = v_id;
    perform private.audit('update', 'church_event', v_id, jsonb_build_object('organization_id', v_church, 'title', p ->> 'title'));
  end if;
  return v_id;
end $$;

create or replace function public.church_event_remove(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.church_events;
begin
  select * into v from public.church_events where id = p_id and removed_at is null;
  if not found or not private.can_manage(v.church_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.church_events set removed_at = now(), removed_reason = btrim(p_reason) where id = p_id;
  perform private.audit('remove', 'church_event', p_id, jsonb_build_object('organization_id', v.church_id, 'reason', p_reason));
end $$;

-- the timeline: events people added, plus milestones the app knows (each Encargado, baptisms and marriages per year)
create or replace function public.church_timeline(p_church uuid) returns table (id uuid, source text, event_date date, date_precision text, kind text, title text, body text,
  link text, is_public boolean, created_name text, can_edit boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.organizations where id = p_church and kind = 'church') or not private.can_read_org(p_church) then raise exception 'Not allowed'; end if;
  return query
  select e.id, 'evento', e.event_date, e.date_precision, e.kind, e.title, e.body, e.link, e.is_public, e.created_name, private.can_manage(p_church)
    from public.church_events e where e.church_id = p_church and e.removed_at is null
  union all
  select p.id, 'encargado', coalesce(p.start_date, p.created_at::date), 'day', 'encargado',
    private.pname(p.person_id) || case when p.title = 'suplente' then ' · Suplente' else '' end,
    case when p.end_date is not null then 'Hasta ' || to_char(p.end_date, 'DD/MM/YYYY') end, null, false, null, false
    from public.positions p where p.organization_id = p_church and p.title in ('encargado','suplente')
  union all
  select null, 'bautismos', make_date(y.yr, 12, 31), 'year', 'bautismos', y.n || case when y.n = 1 then ' bautismo' else ' bautismos' end, null, null, false, null, false
    from (select extract(year from x.d)::int yr, count(*)::int n from (
            select c.ceremony_date d from public.ceremonies c where c.church_id = p_church and c.kind = 'bautismo'
            union all
            select pe.baptism_date from public.people pe where pe.church_id = p_church and pe.baptism_date is not null
              and not exists (select 1 from public.ceremonies c where c.person_id = pe.id and c.kind = 'bautismo')) x group by 1) y
  union all
  select null, 'matrimonios', make_date(y.yr, 12, 31), 'year', 'matrimonios', y.n || case when y.n = 1 then ' matrimonio' else ' matrimonios' end, null, null, false, null, false
    from (select extract(year from m.marriage_date)::int yr, count(*)::int n from public.marriages m
          where m.church_id = p_church and m.removed_at is null group by 1) y
  order by 3 desc, 2;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.holiday_save(jsonb)','public.holidays_list(uuid)','public.holiday_board(uuid,uuid)','public.holiday_request(jsonb)',
                           'public.church_event_save(jsonb)','public.church_event_remove(uuid,text)','public.church_timeline(uuid)','private.holiday_orgs(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
