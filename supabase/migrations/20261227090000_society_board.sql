-- Directiva of a sociedad or departamento (owner, 26 Dec 2026): Encargado, Secretario and Tesorero, plus optional ones
-- (Departamento espiritual, Departamento social…). The Encargado de sociedad names his directiva; his Secretario may
-- choose too, and that waits for the Encargado local. The first time it is complete, the local church is told.
-- The directory shows a sociedad only its own kind of sociedad. Actas keep who was present and the details of the meeting.
create table if not exists public.position_proposals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id), person_id uuid not null references public.people(id) on delete cascade,
  title public.position_title not null, custom_title text check (custom_title is null or length(custom_title) between 2 and 60),
  contact_email text, status text not null default 'pending' check (status in ('pending','approved','rejected','replaced')),
  proposed_person uuid references public.people(id) on delete set null, proposed_name text, proposed_at timestamptz not null default now(),
  decided_name text, decided_at timestamptz, decision_note text,
  check (title <> 'otro' or custom_title is not null)
);
create index if not exists position_proposals_org on public.position_proposals(organization_id, status);
create index if not exists position_proposals_person on public.position_proposals(person_id);
create index if not exists position_proposals_by on public.position_proposals(proposed_person);
alter table public.position_proposals enable row level security;
alter table public.organizations add column if not exists board_completed_at timestamptz;
alter table public.minutes add column if not exists present jsonb not null default '[]'::jsonb, add column if not exists details jsonb not null default '{}'::jsonb;

create or replace function private.same_slot(p_title public.position_title, p_custom text, q_title public.position_title, q_custom text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case when p_title = 'otro' then q_title = 'otro' and lower(btrim(p_custom)) = lower(btrim(q_custom))
    when p_title in ('encargado','lider') then q_title in ('encargado','lider') else p_title = q_title end
$$;

create or replace function public.board_get(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o public.organizations; v_mine boolean := p_org in (select private.society_orgs());
begin
  select * into o from public.organizations where id = p_org and kind in ('church','society','department');
  if not found or not (v_mine or private.can_read_org(p_org)) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'completed_at', o.board_completed_at,
    'can_name', private.can_appoint(p_org, 'secretario'), 'can_name_leader', private.can_appoint(p_org, 'encargado'),
    'can_propose', o.kind <> 'church' and v_mine and not private.can_appoint(p_org, 'secretario'),
    'can_decide', o.kind <> 'church' and private.can_appoint(p_org, 'encargado'),
    'held', coalesce((select jsonb_agg(jsonb_build_object('position_id', p.id, 'person_id', p.person_id, 'person', private.pname(p.person_id), 'title', p.title, 'custom_title', p.custom_title, 'contact_email', p.contact_email, 'since', p.start_date)
        order by array_position(array['encargado','lider','suplente','secretario','tesorero','ayudante','otro'], p.title::text), p.custom_title) from public.positions p where p.organization_id = p_org and p.end_date is null), '[]'),
    'proposals', case when o.kind = 'church' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'person_id', q.person_id, 'person', private.pname(q.person_id), 'title', q.title, 'custom_title', q.custom_title,
        'status', q.status, 'by', q.proposed_name, 'at', q.proposed_at, 'note', q.decision_note, 'decided_name', q.decided_name) order by q.proposed_at)
      from public.position_proposals q where q.organization_id = p_org and (q.status = 'pending' or (q.status = 'rejected' and q.decided_at > now() - interval '30 days'
        and not exists (select 1 from public.position_proposals n where n.organization_id = p_org and n.proposed_at > q.proposed_at and private.same_slot(q.title, q.custom_title, n.title, n.custom_title))))), '[]') end);
end $$;

-- what is waiting for the Encargado local in the sociedades and departamentos of his church
create or replace function public.board_pending(p_church uuid) returns table (id uuid, organization_id uuid, org_name text, person text, title text, custom_title text, by_name text, proposed_at timestamptz, now_person text, can_decide boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_church) then raise exception 'Not allowed'; end if;
  return query select q.id, q.organization_id, o.name, private.pname(q.person_id), q.title::text, q.custom_title, q.proposed_name, q.proposed_at,
    (select private.pname(p.person_id) from public.positions p where p.organization_id = q.organization_id and p.end_date is null and private.same_slot(q.title, q.custom_title, p.title, p.custom_title) limit 1),
    private.can_appoint(q.organization_id, 'encargado')
  from public.position_proposals q join public.organizations o on o.id = q.organization_id where q.status = 'pending' and o.parent_id = p_church order by o.name, q.proposed_at;
end $$;

-- name someone: directly when this person may, otherwise it waits for the Encargado local
create or replace function public.board_set(p jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid := nullif(p ->> 'organization_id', '')::uuid; v_person uuid := nullif(p ->> 'person_id', '')::uuid; v_title public.position_title := (p ->> 'title')::public.position_title;
  v_custom text := nullif(btrim(p ->> 'custom_title'), ''); o public.organizations;
begin
  select * into o from public.organizations where id = v_org and kind in ('society','department') and active;
  if not found then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.people where id = v_person and church_id = o.parent_id and status = 'active') then raise exception 'Choose an active person'; end if;
  if v_title = 'otro' and length(coalesce(v_custom, '')) < 2 then raise exception 'Enter the title'; end if;
  if private.can_appoint(v_org, v_title) then
    update public.position_proposals q set status = 'replaced', decided_at = now(), decided_name = private.my_name() where q.organization_id = v_org and q.status = 'pending' and private.same_slot(v_title, v_custom, q.title, q.custom_title);
    perform public.position_assign(p || jsonb_build_object('custom_title', case when v_title = 'otro' then v_custom end));
    return 'named';
  end if;
  if v_org not in (select private.society_orgs()) or v_title in ('encargado','lider','suplente') then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.positions x where x.organization_id = v_org and x.person_id = v_person and x.end_date is null and private.same_slot(v_title, v_custom, x.title, x.custom_title)) then raise exception 'That person already holds this position'; end if;
  update public.position_proposals q set status = 'replaced', decided_at = now(), decided_name = private.my_name() where q.organization_id = v_org and q.status = 'pending' and private.same_slot(v_title, v_custom, q.title, q.custom_title);
  insert into public.position_proposals(organization_id, person_id, title, custom_title, contact_email, proposed_person, proposed_name)
  values (v_org, v_person, v_title, case when v_title = 'otro' then left(v_custom, 60) end, nullif(lower(btrim(p ->> 'contact_email')), ''), private.my_person(), private.my_name());
  perform private.notify_org(o.parent_id, 'Directiva por aprobar: ' || o.name, private.pname(v_person) || ' · ' || case when v_title = 'otro' then v_custom else initcap(v_title::text) end, '#/personas/sociedades');
  perform private.audit('board_propose', 'organization', o.parent_id, jsonb_build_object('society', o.name, 'person', private.pname(v_person), 'title', coalesce(v_custom, v_title::text)));
  return 'proposed';
end $$;

create or replace function public.board_decide(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare q public.position_proposals; o public.organizations; v_what text;
begin
  select * into q from public.position_proposals where id = p_id for update;
  if not found or q.status <> 'pending' then raise exception 'That step is not possible now'; end if;
  if not private.can_appoint(q.organization_id, 'encargado') then raise exception 'Not allowed'; end if;
  select * into o from public.organizations where id = q.organization_id;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.position_proposals set status = case when p_ok then 'approved' else 'rejected' end, decided_name = private.my_name(), decided_at = now(), decision_note = nullif(left(btrim(p_note), 500), '') where id = p_id;
  if p_ok then perform public.position_assign(jsonb_build_object('person_id', q.person_id, 'organization_id', q.organization_id, 'title', q.title, 'custom_title', q.custom_title, 'contact_email', q.contact_email)); end if;
  v_what := private.pname(q.person_id) || ' · ' || coalesce(q.custom_title, initcap(q.title::text));
  if q.proposed_person is not null then
    perform private.notify_person(q.proposed_person, case when p_ok then 'Aprobado: ' else 'No aprobado: ' end || o.name, v_what || coalesce(' · ' || nullif(btrim(p_note), ''), ''), '#/personas/sociedades'); end if;
  if not p_ok then perform private.audit('board_reject', 'organization', o.parent_id, jsonb_build_object('society', o.name, 'who', v_what, 'reason', p_note)); end if;
end $$;

-- the first time a directiva is complete, the local church hears about it
create or replace function private.board_complete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.organizations; v_list text;
begin
  select * into o from public.organizations where id = new.organization_id;
  if o.kind not in ('society','department') or o.board_completed_at is not null then return new; end if;
  if (select count(distinct case when title = 'lider' then 'encargado' else title::text end) from public.positions where organization_id = o.id and end_date is null
      and title::text = any(case when o.kind = 'society' then array['encargado','lider','secretario','tesorero'] else array['encargado','lider','secretario'] end)) < (case when o.kind = 'society' then 3 else 2 end) then return new; end if;
  update public.organizations set board_completed_at = now() where id = o.id;
  select string_agg(case when title = 'otro' then custom_title else initcap(title::text) end || ': ' || private.pname(person_id), ' · ' order by array_position(array['encargado','lider','secretario','tesorero','ayudante','otro'], title::text)) into v_list
  from public.positions where organization_id = o.id and end_date is null;
  perform private.notify_org(o.parent_id, 'Directiva completa: ' || o.name, left(v_list, 900), '#/personas/sociedades');
  return new;
end $$;
create or replace trigger board_complete after insert on public.positions for each row execute function private.board_complete();

-- who was present and the details of a meeting
create or replace function private.minute_extra(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_present jsonb; v_details jsonb;
begin
  if jsonb_typeof(p -> 'present') = 'array' then
    if jsonb_array_length(p -> 'present') > 500 then raise exception 'Check the dates'; end if;
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('person', nullif(x ->> 'person', ''), 'name', left(btrim(x ->> 'name'), 120), 'role', nullif(left(btrim(x ->> 'role'), 80), ''),
      'grp', case when x ->> 'grp' in ('directiva','miembro') then x ->> 'grp' else 'otro' end)) order by n), '[]') into v_present
    from jsonb_array_elements(p -> 'present') with ordinality e(x, n) where coalesce(btrim(x ->> 'name'), '') <> '';
  end if;
  if jsonb_typeof(p -> 'details') = 'object' then
    select coalesce(jsonb_object_agg(k, left(btrim(p -> 'details' ->> k), case when k in ('agenda','closing') then 5000 else 200 end)), '{}') into v_details
    from unnest(array['start_time','end_time','place','presides','secretary','prayer_open','prayer_close','agenda','closing','next_date']) k where coalesce(btrim(p -> 'details' ->> k), '') <> '';
  end if;
  update public.minutes set present = coalesce(v_present, present), details = coalesce(v_details, details) where id = p_id;
end $$;
create or replace function public.minute_docs(p_org uuid, p_year int) returns table (id uuid, present jsonb, details jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_minutes(p_org) then raise exception 'Not allowed'; end if;
  return query select m.id, m.present, m.details from public.minutes m where m.organization_id = p_org and m.removed_at is null and (p_year is null or extract(year from m.meeting_date) = p_year);
end $$;

-- the functions below keep their text; only the parts named here change
do $do$
declare e record; s text;
begin
  for e in select * from (values
    -- a sociedad has its own Tesorero; naming an Encargado ends the old Líder; an optional one replaces the same optional one
    (1, 'public.position_assign(jsonb)', $a$if v_title = 'tesorero' and v_kind in ('society','department') then raise exception 'Not for a society'; end if;$a$, $b$$b$),
    (2, 'public.position_assign(jsonb)', $a$where organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro';$a$, $b$where organization_id = v_org and end_date is null and case when v_kind in ('society','department') then private.same_slot(v_title, p ->> 'custom_title', title, custom_title) else title = v_title and v_title <> 'otro' end;$b$),
    (3, 'public.minute_save(jsonb)', $a$  -- agreements: existing ones$a$, $b$  perform private.minute_extra(v_id, p);
  -- agreements: existing ones$b$),
    -- an officer of a sociedad or departamento only: the same sociedad elsewhere, and only its Encargado, Secretario and Tesorero
    (4, 'public.directory(text,uuid)', $a$      and (p_subtype is null or o.subtype = p_subtype)$a$, $b$      and (exists (select 1 from private.read_orgs()) or exists (select 1 from private.it_orgs()) or not exists (select 1 from private.society_orgs())
        or (p.title in ('encargado','lider','secretario','tesorero') and exists (select 1 from private.society_orgs() s join public.organizations mo on mo.id = s
          where mo.kind = o.kind and (lower(mo.name) = lower(o.name) or (mo.subtype is not null and mo.subtype = o.subtype)))))
      and (p_subtype is null or o.subtype = p_subtype)$b$),
    (5, 'public.push_targets(text,text,uuid,uuid)', $a$when n.link = '#/cultos/programa' then 'secretaria'$a$, $b$when n.link in ('#/cultos/programa','#/personas/sociedades') then 'secretaria'$b$)) q(n, fn, a, b) order by n loop
    s := pg_get_functiondef(e.fn::regprocedure);
    if position(e.a in s) = 0 then raise exception 'Text not found in %, change %', e.fn, e.n; end if;
    execute replace(s, e.a, e.b);
  end loop;
end $do$;

do $$ declare f text; begin
  foreach f in array array['private.same_slot(public.position_title,text,public.position_title,text)','private.board_complete()','private.minute_extra(uuid,jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['public.board_get(uuid)','public.board_pending(uuid)','public.board_set(jsonb)','public.board_decide(uuid,boolean,text)','public.minute_docs(uuid,int)'] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
