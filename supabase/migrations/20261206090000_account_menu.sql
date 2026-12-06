-- Account menu like Finance: my name, my preferences (follow the person to other devices), and feedback.

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  language text check (language in ('es','en')),
  appearance text check (appearance in ('automatic','light','dark')),
  accent text check (accent in ('blue','green','purple')),
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
create policy "own preferences" on public.user_preferences for select to authenticated using (user_id = auth.uid());

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  email text,
  person_id uuid references public.people(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  kind text not null check (kind in ('issue','idea','question','other')),
  subject text not null check (char_length(subject) between 3 and 120),
  message text not null check (char_length(message) between 5 and 4000),
  page text, device text,
  status text not null default 'new' check (status in ('new','seen','done')),
  note text
);
alter table public.feedback enable row level security;
-- no direct reads or writes: everything goes through the functions below

-- Who reads the feedback inbox: the Master Administrator and the international leaders.
create or replace function private.reads_feedback() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (select 1 from private.admin_orgs() a join public.organizations o on o.id = a where o.kind = 'international')
$$;
grant execute on function private.reads_feedback() to authenticated;

create or replace function public.set_my_preferences(p_language text, p_appearance text, p_accent text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  insert into public.user_preferences(user_id, language, appearance, accent) values (auth.uid(), p_language, p_appearance, p_accent)
  on conflict (user_id) do update set language = coalesce(excluded.language, user_preferences.language),
    appearance = coalesce(excluded.appearance, user_preferences.appearance), accent = coalesce(excluded.accent, user_preferences.accent), updated_at = now();
end $$;

-- A person corrects their own name and hermano/hermana (sex) on their own record.
create or replace function public.set_my_name(p_first text, p_last text, p_sex text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person();
begin
  if v_me is null then raise exception 'Your record is not set up yet'; end if;
  if char_length(trim(coalesce(p_first,''))) < 2 or char_length(trim(coalesce(p_last,''))) < 2 then raise exception 'Enter your first and last name'; end if;
  if p_sex not in ('M','F') then raise exception 'Choose brother or sister'; end if;
  update public.people set first_name = trim(p_first), last_name = trim(p_last), sex = p_sex where id = v_me;
  perform private.audit('update_own_name', 'people', v_me, jsonb_build_object('first_name', trim(p_first), 'last_name', trim(p_last)));
end $$;

create or replace function public.submit_feedback(p_kind text, p_subject text, p_message text, p_page text, p_device text, p_org uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  if (select count(*) from public.feedback where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then raise exception 'Too many messages, try again later'; end if;
  insert into public.feedback(user_id, email, person_id, organization_id, kind, subject, message, page, device)
  values (auth.uid(), auth.jwt() ->> 'email', private.my_person(), p_org, p_kind, trim(p_subject), trim(p_message), left(p_page, 200), left(p_device, 300))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.feedback_inbox() returns table (
  id uuid, created_at timestamptz, email text, person_name text, org_name text, kind text, subject text, message text,
  page text, device text, status text, note text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.reads_feedback() then raise exception 'Not allowed'; end if;
  return query select f.id, f.created_at, f.email, nullif(trim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), ''), o.name,
    f.kind, f.subject, f.message, f.page, f.device, f.status, f.note
  from public.feedback f left join public.people p on p.id = f.person_id left join public.organizations o on o.id = f.organization_id
  order by (f.status = 'new') desc, f.created_at desc limit 500;
end $$;

create or replace function public.set_feedback_status(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not private.reads_feedback() then raise exception 'Not allowed'; end if;
  if p_status not in ('new','seen','done') then raise exception 'Unknown status'; end if;
  update public.feedback set status = p_status, note = coalesce(p_note, note) where id = p_id;
  if not found then raise exception 'Not found'; end if;
end $$;

-- app_context also carries the person's preferences and whether they read feedback.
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
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb))
$$;

revoke execute on function public.set_my_preferences(text,text,text), public.set_my_name(text,text,text),
  public.submit_feedback(text,text,text,text,text,uuid), public.feedback_inbox(), public.set_feedback_status(uuid,text,text) from public, anon;
grant execute on function public.set_my_preferences(text,text,text), public.set_my_name(text,text,text),
  public.submit_feedback(text,text,text,text,text,uuid), public.feedback_inbox(), public.set_feedback_status(uuid,text,text) to authenticated;
