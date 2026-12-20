-- Calendar reminders: a confirmed preaching, or a meeting, goes on the signed-in person's own church Google Calendar
-- with reminders one week and three days before. The "calendar" Edge Function only ever writes the caller's own calendar
-- (the robot acts as that person, which each Workspace's administrator must allow once); this table remembers the event.
create table if not exists public.calendar_sync (
  kind text not null check (kind in ('preaching','meeting')),
  ref_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  google_event_id text,
  status text not null check (status in ('ok','removed','error')),
  note text check (note is null or length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (kind, ref_id, user_id)
);
alter table public.calendar_sync enable row level security;
-- reads and writes only through the functions below

-- What to put on the caller's calendar. A preaching only for its preacher; a meeting for anyone who can see it.
create or replace function public.calendar_payload(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare pa public.preaching_assignments; m public.meetings; ch public.organizations; v_prev text;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  select google_event_id into v_prev from public.calendar_sync where kind = p_kind and ref_id = p_id and user_id = auth.uid() and status = 'ok';
  if p_kind = 'preaching' then
    select * into pa from public.preaching_assignments where id = p_id;
    if not found or pa.preacher_person is distinct from private.my_person() then raise exception 'Not allowed'; end if;
    select * into ch from public.organizations where id = pa.church_id;
    return jsonb_build_object('kind', p_kind, 'id', p_id, 'event_id', v_prev, 'active', pa.status = 'confirmado',
      'title', 'Predicar · ' || ch.name, 'date', pa.service_date, 'time', pa.service_time, 'minutes', 90,
      'place', nullif(concat_ws(', ', 'Iglesia de Dios (Israelita) ' || ch.name, ch.address), ''),
      'notes', nullif(concat_ws(E'\n', pa.note, 'Iddi Secretaría · Mis predicaciones'), ''), 'repeat', 'none', 'until', null);
  elsif p_kind = 'meeting' then
    select * into m from public.meetings where id = p_id;
    if not found or not (private.can_read_org(m.organization_id) or exists (select 1 from private.society_orgs() s where s = m.organization_id)) then raise exception 'Not allowed'; end if;
    return jsonb_build_object('kind', p_kind, 'id', p_id, 'event_id', v_prev, 'active', m.cancelled_at is null,
      'title', m.title || ' · ' || (select name from public.organizations where id = m.organization_id), 'date', m.first_date, 'time', m.start_time, 'minutes', 90,
      'place', m.place, 'notes', m.notes, 'repeat', m.repeat, 'until', m.until);
  end if;
  raise exception 'Not allowed';
end $$;

-- Remember what Google answered for the caller's own calendar.
create or replace function public.calendar_sync_mark(p_kind text, p_id uuid, p_event text, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or p_kind not in ('preaching','meeting') or p_status not in ('ok','removed','error') then raise exception 'Not allowed'; end if;
  perform public.calendar_payload(p_kind, p_id); -- the same rule: only what the caller may put on their calendar
  insert into public.calendar_sync(kind, ref_id, user_id, google_event_id, status, note, updated_at)
  values (p_kind, p_id, auth.uid(), nullif(p_event, ''), p_status, left(nullif(btrim(p_note), ''), 300), now())
  on conflict (kind, ref_id, user_id) do update set google_event_id = coalesce(excluded.google_event_id, calendar_sync.google_event_id),
    status = excluded.status, note = excluded.note, updated_at = now();
end $$;

-- Which of these are already on the caller's calendar (to show "En su calendario").
create or replace function public.calendar_mine(p_kind text) returns table (ref_id uuid, status text, note text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.ref_id, c.status, c.note from public.calendar_sync c where c.kind = p_kind and c.user_id = auth.uid()
$$;

do $$
declare f text;
begin
  foreach f in array array['public.calendar_payload(text,uuid)','public.calendar_sync_mark(text,uuid,text,text,text)','public.calendar_mine(text)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
