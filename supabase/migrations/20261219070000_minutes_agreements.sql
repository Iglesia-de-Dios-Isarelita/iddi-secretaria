-- Actas y acuerdos: minutes of a church's board meetings (kept private: only the church's officers and the levels
-- above read them) and of each society's meetings, with numbered agreements that stay "vigente" until they are
-- fulfilled or repealed (with the reason). Agreements are numbered per place and year: AL-2026-001 for a church,
-- AS-2026-001 for a society, AD-2026-001 for a department.
create table if not exists public.minutes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  meeting_date date not null,
  title text not null check (length(btrim(title)) between 2 and 160),
  attendees text check (attendees is null or length(attendees) <= 2000),
  body text check (body is null or length(body) <= 30000),
  removed_at timestamptz, removed_reason text,
  created_by uuid default auth.uid(), created_person uuid, created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now()
);
create index if not exists minutes_org_date on public.minutes(organization_id, meeting_date desc);
create table if not exists public.local_agreements (
  id uuid primary key default gen_random_uuid(),
  minute_id uuid not null references public.minutes(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  number text not null,
  body text not null check (length(btrim(body)) between 2 and 2000),
  status text not null default 'vigente' check (status in ('vigente','cumplido','derogado')),
  status_note text check (status_note is null or length(status_note) <= 500),
  status_at timestamptz, created_at timestamptz not null default now()
);
create unique index if not exists local_agreements_number on public.local_agreements(organization_id, number);
alter table public.minutes enable row level security;
alter table public.local_agreements enable row level security;
-- reads and writes only through the functions below

-- Who keeps the minutes of a place: the church's officers (and the levels above) for a church; for a society or
-- department, also its own officers.
create or replace function private.can_minutes(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.organizations o where o.id = p_org and o.kind in ('church','society','department'))
    and (private.can_manage(p_org) or p_org in (select private.society_orgs()))
$$;

create or replace function private.agreement_prefix(p_org uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case kind when 'church' then 'AL' when 'society' then 'AS' else 'AD' end from public.organizations where id = p_org
$$;

create or replace function public.minute_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'organization_id', '')::uuid; v_old public.minutes;
  v_date date := nullif(p ->> 'meeting_date', '')::date; a jsonb; v_prefix text; v_year text; v_next int; v_new int := 0;
begin
  if v_id is not null then
    select * into v_old from public.minutes where id = v_id and removed_at is null; if not found then raise exception 'Not found'; end if;
    v_org := v_old.organization_id;
  end if;
  if v_org is null or not private.can_minutes(v_org) then raise exception 'Not allowed'; end if;
  if v_date is null then raise exception 'Choose the date'; end if;
  if v_date > current_date then raise exception 'Record it after it happens'; end if;
  if length(btrim(coalesce(p ->> 'title', ''))) < 2 then raise exception 'Enter the title and the text'; end if;
  if v_id is null then
    insert into public.minutes(organization_id, meeting_date, title, created_person) values (v_org, v_date, btrim(p ->> 'title'), private.my_person()) returning id into v_id;
  end if;
  update public.minutes set meeting_date = v_date, title = btrim(p ->> 'title'), attendees = nullif(btrim(p ->> 'attendees'), ''),
    body = nullif(btrim(p ->> 'body'), ''), updated_by = auth.uid(), updated_at = now() where id = v_id;
  -- agreements: existing ones may be reworded while still vigente; new ones get the next number for the year
  v_prefix := private.agreement_prefix(v_org); v_year := to_char(v_date, 'YYYY');
  for a in select * from jsonb_array_elements(coalesce(p -> 'agreements', '[]'::jsonb)) loop
    if length(btrim(coalesce(a ->> 'body', ''))) < 2 then continue; end if;
    if nullif(a ->> 'id', '') is not null then
      update public.local_agreements set body = btrim(a ->> 'body') where id = (a ->> 'id')::uuid and minute_id = v_id and status = 'vigente';
    else
      perform pg_advisory_xact_lock(hashtext('agreements:' || v_org::text));
      select coalesce(max(split_part(number, '-', 3)::int), 0) + 1 into v_next from public.local_agreements
        where organization_id = v_org and number like v_prefix || '-' || v_year || '-%';
      insert into public.local_agreements(minute_id, organization_id, number, body)
        values (v_id, v_org, v_prefix || '-' || v_year || '-' || lpad(v_next::text, 3, '0'), btrim(a ->> 'body'));
      v_new := v_new + 1;
    end if;
  end loop;
  perform private.audit(case when v_old.id is null then 'minute_add' else 'minute_update' end, 'minute', v_id,
    jsonb_build_object('organization_id', v_org, 'title', btrim(p ->> 'title'), 'date', v_date, 'new_agreements', v_new));
  return v_id;
end $$;

create or replace function public.minute_remove(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.minutes;
begin
  select * into m from public.minutes where id = p_id and removed_at is null; if not found then raise exception 'Not found'; end if;
  if not private.can_minutes(m.organization_id) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why'; end if;
  if exists (select 1 from public.local_agreements where minute_id = p_id and status <> 'vigente') then raise exception 'This record has agreements already fulfilled or repealed'; end if;
  update public.minutes set removed_at = now(), removed_reason = btrim(p_reason) where id = p_id;
  perform private.audit('minute_remove', 'minute', p_id, jsonb_build_object('organization_id', m.organization_id, 'reason', btrim(p_reason)));
end $$;

create or replace function public.minutes_list(p_org uuid, p_year int) returns table (id uuid, organization_id uuid, org_name text, meeting_date date, title text,
  attendees text, body text, agreements jsonb, created_name text, can_edit boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_minutes(p_org) then raise exception 'Not allowed'; end if;
  return query select m.id, m.organization_id, o.name, m.meeting_date, m.title, m.attendees, m.body,
    coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'number', a.number, 'body', a.body, 'status', a.status, 'status_note', a.status_note) order by a.number)
              from public.local_agreements a where a.minute_id = m.id), '[]'::jsonb),
    private.pname(m.created_person), true
  from public.minutes m join public.organizations o on o.id = m.organization_id
  where m.organization_id = p_org and m.removed_at is null and (p_year is null or extract(year from m.meeting_date) = p_year)
  order by m.meeting_date desc, m.created_at desc;
end $$;

create or replace function public.agreements_list(p_org uuid, p_status text) returns table (id uuid, number text, body text, status text, status_note text, status_at timestamptz,
  meeting_date date, minute_title text, minute_id uuid)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_minutes(p_org) then raise exception 'Not allowed'; end if;
  return query select a.id, a.number, a.body, a.status, a.status_note, a.status_at, m.meeting_date, m.title, m.id
  from public.local_agreements a join public.minutes m on m.id = a.minute_id
  where a.organization_id = p_org and m.removed_at is null and (p_status is null or a.status = p_status)
  order by m.meeting_date desc, a.number desc;
end $$;

create or replace function public.agreement_status(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.local_agreements;
begin
  select * into a from public.local_agreements where id = p_id; if not found then raise exception 'Not found'; end if;
  if not private.can_minutes(a.organization_id) then raise exception 'Not allowed'; end if;
  if p_status not in ('vigente','cumplido','derogado') then raise exception 'Not allowed'; end if;
  if p_status = 'derogado' and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Say why it was repealed'; end if;
  update public.local_agreements set status = p_status, status_note = nullif(btrim(p_note), ''), status_at = now() where id = p_id;
  perform private.audit('agreement_status', 'agreement', p_id, jsonb_build_object('organization_id', a.organization_id, 'number', a.number, 'status', p_status, 'reason', p_note));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.minute_save(jsonb)','public.minute_remove(uuid,text)','public.minutes_list(uuid,int)','public.agreements_list(uuid,text)','public.agreement_status(uuid,text,text)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
revoke execute on function private.can_minutes(uuid) from public, anon;
revoke execute on function private.agreement_prefix(uuid) from public, anon;
