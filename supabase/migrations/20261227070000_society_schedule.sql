-- Programa de sociedades (owner, 26 Dec 2026). preaching_assignments now holds any part of a service: predicador,
-- superintendente, dinámica, refrigerio or another. A sociedad asks an obrero of its zone directly (no approval; the local
-- secretary is told). Anyone else of the church (la grey) is asked in Congregación when he has the app, or just written down.
-- The same person may have two parts the same day; only another church less than three hours apart is refused.
alter table public.preaching_assignments add column if not exists role text not null default 'predicador' check (role in ('predicador','superintendente','dinamica','refrigerio','otro')),
  add column if not exists role_label text check (role_label is null or length(role_label) <= 80),
  add column if not exists society_id uuid references public.organizations(id),
  add column if not exists person_name text check (person_name is null or length(person_name) <= 120),
  add column if not exists no_app boolean not null default false;
alter table public.preaching_assignments alter column preacher_person drop not null;
alter table public.preaching_assignments add constraint preaching_assignments_who check (preacher_person is not null or person_name is not null);
create index if not exists preaching_society_date on public.preaching_assignments(society_id, service_date) where society_id is not null;
create index if not exists preaching_person_date on public.preaching_assignments(preacher_person, service_date);
alter table public.preacher_requests add column if not exists role text not null default 'predicador' check (role in ('predicador','superintendente'));

create or replace function private.duty_label(p_role text, p_label text) returns text language sql immutable set search_path = public, pg_temp as $$
  select case p_role when 'predicador' then 'Predicador' when 'superintendente' then 'Superintendente' when 'dinamica' then 'Dinámica' when 'refrigerio' then 'Refrigerio' else coalesce(p_label, 'Participación') end
$$;
create or replace function private.duty_place(p_church uuid, p_society uuid) returns text language sql stable security definer set search_path = public, pg_temp as $$
  select concat_ws(' · ', (select name from public.organizations where id = p_society), (select name from public.organizations where id = p_church))
$$;
-- where he is that day at another church, too close in time to be at both (an unknown time counts as close)
create or replace function private.duty_clash(p_person uuid, p_church uuid, p_date date, p_time time, p_except uuid default null) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select string_agg(distinct c.name, ', ') from public.preaching_assignments a join public.organizations c on c.id = a.church_id
  where a.preacher_person = p_person and a.service_date = p_date and a.status in ('pendiente','confirmado') and a.church_id <> p_church and a.id is distinct from p_except
    and (a.service_time is null or p_time is null or abs(extract(epoch from a.service_time - p_time)) < 10800)
$$;
create or replace function private.duty_away(p_person uuid, p_date date) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.preacher_unavailable u where u.person_id = p_person and p_date between u.from_date and u.to_date)
$$;
-- 'obrero' (of the church or its zone), 'grey' (any other active member of the church) or null when he cannot be asked from here
create or replace function private.duty_group(p_person uuid, p_church uuid, p_society uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when o.person_id is not null and o.status <> 'active' then null
    when (o.person_id is not null or pe.preaches) and (pe.church_id = p_church or ((select kind from public.organizations where id = p_society) is distinct from 'department'
      and (select parent_id from public.organizations where id = pe.church_id) = (select parent_id from public.organizations where id = p_church))) then 'obrero'
    when pe.church_id = p_church and p_society is not null then 'grey' end
  from public.people pe left join public.obreros o on o.person_id = pe.id where pe.id = p_person and pe.status = 'active' and pe.access_blocked_at is null
$$;

create or replace function public.duty_people(p_church uuid, p_society uuid) returns table (id uuid, name text, church text, grp text, own boolean, has_app boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_record_service(p_church, p_society) or (p_society is not null and not exists (select 1 from public.organizations o where o.id = p_society and o.parent_id = p_church)) then raise exception 'Not allowed'; end if;
  return query select q.id, q.nm, q.cname, q.g, q.own, q.app from (
    select pe.id, pe.first_name || ' ' || pe.last_name nm, c.name cname, private.duty_group(pe.id, p_church, p_society) g, pe.church_id = p_church own, pe.user_id is not null app
    from public.people pe join public.organizations c on c.id = pe.church_id
    where pe.status = 'active' and (pe.church_id = p_church or c.parent_id = (select parent_id from public.organizations where id = p_church))) q
  where q.g is not null order by q.own desc, q.nm;
end $$;

-- who cannot be there (busy at another church, or away) and what else he does that day, for a list of dates
create or replace function public.duty_days(p_church uuid, p_society uuid, p_from date, p_to date) returns table (person_id uuid, service_date date, service_time time, church text, same_church boolean, part text, away boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_record_service(p_church, p_society) or p_to - p_from > 200 then raise exception 'Not allowed'; end if;
  return query with who as (select d.id from public.duty_people(p_church, p_society) d)
    select a.preacher_person, a.service_date, a.service_time, c.name, a.church_id = p_church, private.duty_label(a.role, a.role_label), false
    from public.preaching_assignments a join who on who.id = a.preacher_person join public.organizations c on c.id = a.church_id
    where a.service_date between p_from and p_to and a.status in ('pendiente','confirmado')
    union all select u.person_id, g::date, null::time, null, false, null, true from public.preacher_unavailable u join who on who.id = u.person_id
      cross join lateral generate_series(greatest(u.from_date, p_from), least(u.to_date, p_to), interval '1 day') g;
end $$;

create or replace function public.duties_list(p_org uuid, p_from date, p_to date) returns table (id uuid, church_id uuid, church text, society_id uuid, society text, service_date date, service_time time, service_type text,
  role text, role_label text, person_id uuid, person text, person_church text, is_obrero boolean, no_app boolean, status text, note text, answer_note text, requested_name text, can_edit boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare v_soc boolean := p_org in (select private.society_orgs());
begin
  if not v_soc and not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select a.id, a.church_id, c.name, a.society_id, so.name, a.service_date, a.service_time, a.service_type, a.role, a.role_label, a.preacher_person,
    coalesce(pe.first_name || ' ' || pe.last_name, a.person_name), pc.name, exists (select 1 from public.obreros o where o.person_id = a.preacher_person) or coalesce(pe.preaches, false), a.no_app,
    a.status, a.note, a.answer_note, private.pname(a.requested_person), private.can_record_service(a.church_id, a.society_id)
  from public.preaching_assignments a join public.organizations c on c.id = a.church_id left join public.organizations so on so.id = a.society_id
    left join public.people pe on pe.id = a.preacher_person left join public.organizations pc on pc.id = pe.church_id
  where (a.society_id = p_org or a.church_id in (select private.descendants(p_org))) and a.service_date between p_from and p_to
  order by a.service_date, a.service_time nulls last, a.society_id nulls first, array_position(array['superintendente','predicador','dinamica','refrigerio','otro'], a.role), a.created_at;
end $$;

-- Save a schedule. p = {church_id, society_id, add: [{service_date, service_time, service_type, role, label, person, name, note}], cancel: [id]}.
-- What can be saved is saved; what cannot comes back with the reason. Each person gets one notice with all his dates.
create or replace function public.duties_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid := nullif(p ->> 'church_id', '')::uuid; v_soc uuid := nullif(p ->> 'society_id', '')::uuid; v_place text; x jsonb; a public.preaching_assignments; v_me uuid := private.my_person();
  v_person uuid; v_name text; v_date date; v_time time; v_role text; v_type text; v_grp text; v_why text; v_user uuid; v_st text; v_noapp boolean; v_label text; v_skip jsonb := '[]'; v_n int := 0; v_c int := 0;
  v_new uuid[] := '{}'; v_gone uuid[] := '{}'; r record;
begin
  if v_church is null or not private.can_record_service(v_church, v_soc) or not exists (select 1 from public.organizations where id = v_church and kind = 'church')
    or (v_soc is not null and not exists (select 1 from public.organizations where id = v_soc and parent_id = v_church)) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(coalesce(p -> 'add', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'add', '[]')) > 300 or jsonb_typeof(coalesce(p -> 'cancel', '[]')) <> 'array' then raise exception 'Check the dates'; end if;
  v_place := private.duty_place(v_church, v_soc);
  for x in select * from jsonb_array_elements(coalesce(p -> 'cancel', '[]')) loop
    update public.preaching_assignments set status = 'cancelado', cancel_reason = 'Cambio en el programa' where id = (x #>> '{}')::uuid and church_id = v_church and society_id is not distinct from v_soc
      and service_date >= current_date and status in ('pendiente','confirmado','rechazado') returning * into a;
    if found then v_c := v_c + 1; v_gone := v_gone || a.id; end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p -> 'add', '[]')) loop
    v_person := nullif(x ->> 'person', '')::uuid; v_name := nullif(left(btrim(x ->> 'name'), 120), ''); v_date := nullif(x ->> 'service_date', '')::date; v_time := nullif(x ->> 'service_time', '')::time;
    v_role := x ->> 'role'; v_type := coalesce(nullif(x ->> 'service_type', ''), 'especial'); v_label := nullif(left(btrim(x ->> 'label'), 80), ''); v_why := null; v_grp := null; v_user := null;
    if v_date is null or v_date < current_date or v_date > current_date + 400 then v_why := 'date';
    elsif v_role is null or v_role not in ('predicador','superintendente','dinamica','refrigerio','otro') then v_why := 'role';
    elsif v_person is null and v_name is null then v_why := 'who';
    elsif v_role in ('predicador','superintendente') and exists (select 1 from public.preaching_assignments q where q.church_id = v_church and q.society_id is not distinct from v_soc and q.service_date = v_date
        and q.service_type = v_type and q.service_time is not distinct from v_time and q.role = v_role and q.status in ('pendiente','confirmado')) then v_why := 'taken';
    elsif v_person is not null then
      perform pg_advisory_xact_lock(hashtext('duty' || v_person::text));
      v_grp := private.duty_group(v_person, v_church, v_soc);
      v_why := case when v_grp is null then 'who' when private.duty_away(v_person, v_date) then 'away' when private.duty_clash(v_person, v_church, v_date, v_time) is not null then 'busy' end;
    end if;
    if v_why is not null then
      v_skip := v_skip || jsonb_build_array(jsonb_build_object('date', v_date, 'role', v_role, 'person', v_person, 'name', coalesce(case when v_grp is not null then private.pname(v_person) end, v_name), 'why', v_why));
      continue;
    end if;
    select user_id into v_user from public.people where id = v_person;
    v_noapp := v_person is null or v_user is null;
    v_st := case when v_noapp or v_person = v_me then 'confirmado' else 'pendiente' end;
    insert into public.preaching_assignments(church_id, society_id, service_date, service_time, service_type, role, role_label, preacher_person, person_name, no_app, status, note, requested_person)
    values (v_church, v_soc, v_date, v_time, v_type, v_role, case when v_role = 'otro' then v_label end, v_person, case when v_person is null then v_name end, v_noapp, v_st, nullif(left(btrim(x ->> 'note'), 300), ''), v_me) returning * into a;
    v_new := v_new || a.id; v_n := v_n + 1;
  end loop;
  -- one notice per person
  for r in select q.preacher_person pid, bool_or(exists (select 1 from public.obreros o where o.person_id = q.preacher_person)) or bool_or(pe.preaches) ob,
      string_agg(to_char(q.service_date, 'DD/MM/YYYY') || ' ' || private.duty_label(q.role, q.role_label), ' · ' order by q.service_date) txt
    from public.preaching_assignments q join public.people pe on pe.id = q.preacher_person where q.id = any(v_new) and q.status = 'pendiente' group by 1 loop
    perform private.notify_person(r.pid, 'Le piden participar en ' || v_place, r.txt || '. Acepte o rechace en la app.', case when r.ob then '#/mis-predicaciones' else '#/mis-participaciones' end);
  end loop;
  for r in select q.preacher_person pid, bool_or(exists (select 1 from public.obreros o where o.person_id = q.preacher_person)) or bool_or(pe.preaches) ob,
      string_agg(to_char(q.service_date, 'DD/MM/YYYY') || ' ' || private.duty_label(q.role, q.role_label), ' · ' order by q.service_date) txt
    from public.preaching_assignments q join public.people pe on pe.id = q.preacher_person where q.id = any(v_gone) and not q.no_app and q.answer_note is null and q.preacher_person is distinct from v_me
      and not exists (select 1 from public.preaching_assignments n where n.id = any(v_new) and n.preacher_person = q.preacher_person and n.service_date = q.service_date and n.role = q.role) group by 1 loop
    perform private.notify_person(r.pid, 'Cambio de programa en ' || v_place, 'Ya no se le necesita: ' || r.txt, case when r.ob then '#/mis-predicaciones' else '#/mis-participaciones' end);
  end loop;
  -- the local secretary is told about a sociedad's schedule; no approval is needed
  if v_soc is not null and v_n + v_c > 0 then
    perform private.notify_org(v_church, 'Programa de ' || (select name from public.organizations where id = v_soc), coalesce((select 'Obreros: ' || string_agg(private.pname(q.preacher_person) || ' (' || to_char(q.service_date, 'DD/MM') || ', '
        || private.duty_label(q.role, q.role_label) || ')', ', ' order by q.service_date) from public.preaching_assignments q where q.id = any(v_new) and private.duty_group(q.preacher_person, v_church, v_soc) = 'obrero'), 'Hizo cambios en su programa.'), '#/cultos/programa');
  end if;
  if v_n + v_c > 0 then perform private.audit('duties_save', 'organization', v_church, jsonb_build_object('society', v_soc, 'added', v_n, 'cancelled', v_c)); end if;
  return jsonb_build_object('saved', v_n, 'cancelled', v_c, 'skipped', v_skip);
end $$;

-- what this person was asked to do (Obreros, Secretaría and Congregación)
create or replace function public.my_duties() returns table (id uuid, church text, society text, service_date date, service_time time, service_type text, role text, role_label text, status text, note text, answer_note text, requested_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, c.name, so.name, a.service_date, a.service_time, a.service_type, a.role, a.role_label, a.status, a.note, a.answer_note, private.pname(a.requested_person)
  from public.preaching_assignments a join public.organizations c on c.id = a.church_id left join public.organizations so on so.id = a.society_id
  where a.preacher_person = private.my_person() and a.service_date >= current_date - 60 order by a.service_date, a.service_time
$$;

create or replace function public.preaching_answer(p_id uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.preaching_assignments; v_t text; v_b text;
begin
  select * into a from public.preaching_assignments where id = p_id for update;
  if not found or a.preacher_person is distinct from private.my_person() then raise exception 'Not allowed'; end if;
  if a.status <> 'pendiente' and not (a.status = 'confirmado' and not p_accept) then raise exception 'This request was already answered'; end if;
  if not p_accept and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.preaching_assignments set status = case when p_accept then 'confirmado' else 'rechazado' end, answer_note = nullif(left(btrim(p_note), 1000), ''), answered_at = now() where id = p_id;
  v_t := private.duty_label(a.role, a.role_label) || case when p_accept then ': aceptó ' else ': no puede ' end || private.pname(a.preacher_person);
  v_b := concat_ws(' · ', to_char(a.service_date, 'DD/MM/YYYY'), (select name from public.organizations where id = a.society_id), nullif(btrim(p_note), ''));
  insert into public.notifications(organization_id, title, body, link) values (a.church_id, v_t, v_b, case when a.society_id is null then '#/cultos/calendario' else '#/cultos/programa' end);
  if a.society_id is not null and a.requested_person is not null and a.requested_person is distinct from a.preacher_person then
    perform private.notify_person(a.requested_person, v_t, v_b, '#/cultos/programa'); end if;
end $$;

create or replace function public.preaching_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.preaching_assignments;
begin
  select * into a from public.preaching_assignments where id = p_id and status in ('pendiente','confirmado') for update;
  if not found or not private.can_record_service(a.church_id, a.society_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.preaching_assignments set status = 'cancelado', cancel_reason = btrim(p_reason) where id = p_id;
  if a.preacher_person is not null and not a.no_app then
    perform private.notify_person(a.preacher_person, 'Cancelado: ' || private.duty_label(a.role, a.role_label) || ' ' || to_char(a.service_date, 'DD/MM/YYYY'), btrim(p_reason),
      case when private.duty_group(a.preacher_person, a.church_id, a.society_id) = 'grey' then '#/mis-participaciones' else '#/mis-predicaciones' end); end if;
  perform private.audit('preaching_cancel', 'organization', a.church_id, jsonb_build_object('date', a.service_date, 'role', a.role, 'reason', p_reason));
end $$;

-- Pedir a Obrero: to preach (predicador) or to lead (superintendente)
create or replace function public.preacher_request_create(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid := nullif(p ->> 'church_id', '')::uuid; v_date date := nullif(p ->> 'service_date', '')::date; v_time time := nullif(p ->> 'service_time', '')::time;
  v_type text := coalesce(nullif(p ->> 'service_type', ''), 'sabado'); v_role text := coalesce(nullif(p ->> 'role', ''), 'predicador'); v_id uuid;
begin
  if v_church is null or not private.can_manage(v_church) or not exists (select 1 from public.organizations where id = v_church and kind = 'church' and active) then raise exception 'Not allowed'; end if;
  if v_date is null or v_date < current_date then raise exception 'Choose a date from today on'; end if;
  if exists (select 1 from public.preaching_assignments a where a.church_id = v_church and a.society_id is null and a.service_date = v_date and a.service_type = v_type and a.role = v_role
             and a.service_time is not distinct from v_time and a.status in ('pendiente','confirmado')) then raise exception 'That service already has a preacher'; end if;
  if exists (select 1 from public.preacher_requests r where r.church_id = v_church and r.service_date = v_date and r.service_type = v_type and r.role = v_role
             and r.service_time is not distinct from v_time and r.status = 'open') then raise exception 'There is already a request for that service'; end if;
  insert into public.preacher_requests(church_id, service_date, service_time, service_type, role, min_rank, note, requested_by, requested_name)
  values (v_church, v_date, v_time, v_type, v_role, nullif(p ->> 'min_rank', '')::public.obrero_rank, nullif(btrim(p ->> 'note'), ''), auth.uid(), private.my_name()) returning id into v_id;
  perform private.notify_org(private.zone_step_org(v_church), 'Piden un ' || lower(private.duty_label(v_role, null)) || ': ' || (select name from public.organizations where id = v_church), to_char(v_date, 'DD/MM/YYYY') || coalesce(' · ' || nullif(btrim(p ->> 'note'), ''), ''), '#/cultos/pedir-obrero');
  perform private.audit('preacher_request', 'organization', v_church, jsonb_build_object('date', v_date, 'role', v_role));
  return v_id;
end $$;
create or replace function public.preacher_request_roles(p_org uuid) returns table (id uuid, role text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select r.id, r.role from public.preacher_requests r where r.church_id in (select d from private.descendants(p_org) d) and r.service_date >= current_date - 60;
end $$;

-- the functions below keep their earlier text; only the parts about roles, clashes and where a notice opens changed
CREATE OR REPLACE FUNCTION public.preacher_request_assign(p_id uuid, p_person uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r public.preacher_requests; v_church text; v_home uuid; v_aid uuid;
begin
  select * into r from public.preacher_requests where id = p_id for update;
  if not found or not private.zone_admin_for(r.church_id) then raise exception 'Not allowed'; end if;
  if r.status <> 'open' or r.service_date < current_date then raise exception 'That step is not possible now'; end if;
  perform 1 from public.obreros where person_id = p_person for update;      -- two officers cannot book him at once
  select pe.church_id into v_home from public.obreros o join public.people pe on pe.id = o.person_id
  where o.person_id = p_person and o.status = 'active' and pe.status = 'active' and pe.preaches and (r.min_rank is null or o.rank >= r.min_rank);
  if v_home is null then raise exception 'Choose who will preach'; end if;
  if private.duty_clash(p_person, r.church_id, r.service_date, r.service_time) is not null then raise exception 'This preacher already has a preaching that day'; end if;
  if exists (select 1 from public.preacher_unavailable u where u.person_id = p_person and r.service_date between u.from_date and u.to_date) then raise exception 'This preacher is not available that day'; end if;
  if exists (select 1 from public.preaching_assignments a where a.church_id = r.church_id and a.society_id is null and a.role = r.role and a.service_date = r.service_date and a.service_type = r.service_type
             and a.service_time is not distinct from r.service_time and a.status in ('pendiente','confirmado')) then raise exception 'That service already has a preacher'; end if;
  select name into v_church from public.organizations where id = r.church_id;
  insert into public.preaching_assignments(church_id, service_date, service_time, service_type, role, preacher_person, note, requested_person)
  values (r.church_id, r.service_date, r.service_time, r.service_type, r.role, p_person, r.note, private.my_person()) returning id into v_aid;
  update public.preacher_requests set status = 'assigned', assignment_id = v_aid, decided_name = private.my_name(), decided_at = now(), decision_note = null where id = p_id;
  perform private.notify_person(p_person, 'Le piden ser ' || lower(private.duty_label(r.role, null)) || ' en ' || v_church, to_char(r.service_date, 'DD/MM/YYYY') || coalesce(' · ' || r.note, '') || '. Acepte o rechace en su Agenda.', '#/agenda');
  perform private.notify_org(r.church_id, 'Obrero asignado: ' || private.pname(p_person), to_char(r.service_date, 'DD/MM/YYYY') || ' · Falta que él acepte.', '#/cultos/pedir-obrero');
  if private.zone_step_org(v_home) is distinct from private.zone_step_org(r.church_id) then
    perform private.notify_org(private.zone_step_org(v_home), 'Un obrero suyo servirá en ' || v_church, private.pname(p_person) || ' · ' || to_char(r.service_date, 'DD/MM/YYYY'), '#/obreros/directorio-obreros');
  end if;
  perform private.audit('preacher_request_assign', 'organization', r.church_id, jsonb_build_object('date', r.service_date, 'preacher', private.pname(p_person)));
end $function$;

CREATE OR REPLACE FUNCTION public.preacher_request_candidates(p_id uuid)
 RETURNS TABLE(person_id uuid, name text, rank obrero_rank, church text, zone text, country text, near integer, busy text, away boolean, upcoming integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare r public.preacher_requests;
begin
  select * into r from public.preacher_requests where id = p_id;
  if not found or not private.zone_admin_for(r.church_id) then raise exception 'Not allowed'; end if;
  return query select o.person_id, pe.first_name || ' ' || pe.last_name, o.rank, c.name, z.name, n.name,
    case when z.id = private.org_up(r.church_id, 'zone') then 0 when n.id = private.org_up(r.church_id, 'national') then 1 else 2 end,
    private.duty_clash(o.person_id, r.church_id, r.service_date, r.service_time),
    exists (select 1 from public.preacher_unavailable u where u.person_id = o.person_id and r.service_date between u.from_date and u.to_date),
    (select count(*)::int from public.preaching_assignments a where a.preacher_person = o.person_id and a.service_date >= current_date and a.status in ('pendiente','confirmado'))
  from public.obreros o join public.people pe on pe.id = o.person_id join public.organizations c on c.id = pe.church_id
    left join public.organizations z on z.id = private.org_up(c.id, 'zone') left join public.organizations n on n.id = private.org_up(c.id, 'national')
  where o.status = 'active' and pe.status = 'active' and pe.preaches and (r.min_rank is null or o.rank >= r.min_rank)
  order by 7, pe.last_name, pe.first_name;
end $function$;

CREATE OR REPLACE FUNCTION public.calendar_payload(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare pa public.preaching_assignments; m public.meetings; ch public.organizations; v_prev text;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  select google_event_id into v_prev from public.calendar_sync where kind = p_kind and ref_id = p_id and user_id = auth.uid() and status = 'ok';
  if p_kind = 'preaching' then
    select * into pa from public.preaching_assignments where id = p_id;
    if not found or pa.preacher_person is distinct from private.my_person() then raise exception 'Not allowed'; end if;
    select * into ch from public.organizations where id = pa.church_id;
    return jsonb_build_object('kind', p_kind, 'id', p_id, 'event_id', v_prev, 'active', pa.status = 'confirmado',
      'title', case when pa.role = 'predicador' then 'Predicar' else private.duty_label(pa.role, pa.role_label) end || ' · ' || private.duty_place(pa.church_id, pa.society_id), 'date', pa.service_date, 'time', pa.service_time, 'minutes', 90,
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
end $function$;

CREATE OR REPLACE FUNCTION public.obrero_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_me uuid := private.my_person(); v_church uuid;
begin
  if v_me is null or not private.is_obrero() then
    return jsonb_build_object('obrero', false, 'email', auth.jwt() ->> 'email');
  end if;
  select church_id into v_church from public.people where id = v_me;
  return jsonb_build_object(
    'obrero', true,
    'person', (select jsonb_build_object('id', pe.id, 'first_name', pe.first_name, 'last_name', pe.last_name, 'email', pe.email) from public.people pe where pe.id = v_me),
    'rank', (select rank from public.obreros where person_id = v_me),
    'since', (select since from public.obreros where person_id = v_me),
    'status', (select status from public.obreros where person_id = v_me),
    'church', (select name from public.organizations where id = v_church),
    'zone', (select name from public.organizations where id = private.org_up(v_church, 'zone')),
    'country', (select name from public.organizations where id = private.org_up(v_church, 'national')),
    'preaching', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'church', c.name, 'service_date', a.service_date, 'service_time', a.service_time,
        'service_type', a.service_type, 'status', a.status, 'note', a.note, 'role', a.role, 'role_label', a.role_label,
        'society', (select name from public.organizations where id = a.society_id)) order by a.service_date, a.service_time)
      from public.preaching_assignments a join public.organizations c on c.id = a.church_id
      where a.preacher_person = v_me and a.service_date >= current_date and a.status in ('pendiente','confirmado')), '[]'),
    'unavailable', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'from_date', u.from_date, 'to_date', u.to_date, 'note', u.note) order by u.from_date)
      from public.preacher_unavailable u where u.person_id = v_me and u.to_date >= current_date), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'at', n.created_at, 'read', n.read_at is not null) order by n.created_at desc)
      from (select * from public.person_notices where person_id = v_me order by created_at desc limit 20) n), '[]'),
    'pending_requests', (select count(*) from public.salidas where person_id = v_me and status = 'pending') + (select count(*) from public.moves where person_id = v_me and status = 'pending'));
end $function$;

CREATE OR REPLACE FUNCTION public.push_targets(p_secret text, p_source text, p_id uuid, p_actor uuid)
 RETURNS TABLE(endpoint text, p256dh text, auth text, title text, body text, link text, tag text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'push_hook') then raise exception 'Not allowed'; end if;
  return query
  with staff as (   -- people whose church email still counts and whose access is not blocked
    select pe.id pid, u.id uid from public.people pe join auth.users u on u.id = pe.user_id
    where pe.status = 'active' and pe.access_blocked_at is null
      and exists (select 1 from public.allowed_domains d where d.active and d.domain = split_part(lower(u.email), '@', 2))),
  heads as (select s.uid, p.organization_id org, p.title::text title from public.positions p join staff s on s.pid = p.person_id
    where p.end_date is null and p.title in ('encargado','suplente','secretario')),
  t as (
    -- to one person: in Obreros when he has it on a phone, otherwise in Secretaría
    select pe.user_id uid, a.app, n.title ttl, n.title ttl_en,
      case when a.app = 'congregacion' then '#/inicio' when a.app = 'obreros' then case n.link when '#/mis-predicaciones' then '#/agenda' when '#/salidas' then '#/solicitudes' when '#/traslado' then '#/solicitudes' else n.link end
           else case when n.link in ('#/agenda','#/salidas','#/traslado','#/expediente') then '#/mis-predicaciones' else n.link end end lnk
    from public.person_notices n join public.people pe on pe.id = n.person_id and pe.status = 'active' and pe.access_blocked_at is null
      cross join lateral (select case when n.link = '#/mis-participaciones' then 'congregacion' when n.link = '#/cultos/programa' then 'secretaria' when exists (select 1 from public.push_subscriptions s where s.user_id = pe.user_id and s.app = 'obreros') then 'obreros' else 'secretaria' end app) a
    where p_source = 'person' and n.id = p_id
    union
    -- to a place: whoever sees that place's notices in Secretaría (same rule as private.admin_orgs)
    select w.uid, 'secretaria', n.title, n.title, coalesce(n.link, '#/inicio')
    from public.notifications n join public.organizations o on o.id = n.organization_id
      join (select h.uid, h.org from heads h
            union select s.uid, a.organization_id from public.app_access a join staff s on s.pid = a.person_id where a.ended_at is null and a.app = 'secretaria' and a.role = 'ayudante'
            union select u.id, i.id from public.app_admins m join auth.users u on lower(u.email) = m.email join public.organizations i on i.kind = 'international') w on w.org = n.organization_id
    where p_source = 'org' and n.id = p_id and o.kind in ('international','national','zone','church')
    union
    -- a published announcement: the members who can read it (same rule as cg_announcements)
    select pe.user_id, 'congregacion', a.title, a.title, '#/anuncios'
    from public.announcements a join public.people pe on pe.user_id is not null and pe.status = 'active' and pe.access_blocked_at is null
    where p_source = 'announcement' and a.id = p_id and a.status = 'published' and (a.expires_on is null or a.expires_on >= current_date)
      and (a.organization_id in (select private.ancestors(pe.church_id)) or exists (select 1 from public.memberships m where m.person_id = pe.id and m.organization_id = a.organization_id))
      and (a.society_subtype is null or exists (select 1 from public.memberships m join public.organizations so on so.id = m.organization_id where m.person_id = pe.id and so.subtype = a.society_subtype))
    union
    -- an announcement waiting for approval: whoever approves at that level
    select h.uid, 'congregacion', 'Anuncio por aprobar', 'Announcement to approve', '#/publicar'
    from public.announcements a join public.organizations lo on lo.id = private.level_org(a.organization_id) join heads h on h.org = lo.id
    where p_source = 'announcement' and a.id = p_id and a.status = 'pending'
      and h.title = any(case lo.kind when 'church' then array['encargado','suplente'] when 'zone' then array['secretario'] else array['encargado','secretario'] end)
    union
    select h.uid, 'congregacion', 'Nueva petición de oración', 'New prayer request', '#/peticiones'
    from public.prayer_requests r join heads h on h.org = r.church_id where p_source = 'prayer' and r.id = p_id and (h.title in ('encargado','suplente') or not r.only_encargado)
    union
    select h.uid, 'congregacion', 'Un miembro pide corregir sus datos', 'A member asks to correct their details', '#/peticiones'
    from public.correction_requests r join heads h on h.org = r.church_id where p_source = 'correction' and r.id = p_id)
  select s.endpoint, s.p256dh, s.auth, case when s.language = 'en' then t.ttl_en else t.ttl end,
    case when s.language = 'en' then 'Tap to see it' else 'Toque para verlo' end, coalesce(t.lnk, '#/inicio'), p_source || ':' || p_id
  from t join public.push_subscriptions s on s.user_id = t.uid and s.app = t.app
  where t.uid is distinct from p_actor;
end $function$;

CREATE OR REPLACE FUNCTION private.service_program(p_church uuid, p_steps jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x jsonb; v_out jsonb := '[]'::jsonb; v_person uuid; v_refs jsonb;
begin
  if p_steps is null or jsonb_typeof(p_steps) = 'null' then return null; end if;
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 60 then raise exception 'Check the order of the service'; end if;
  for x in select * from jsonb_array_elements(p_steps) loop
    if coalesce(x ->> 'kind', '') not in ('canto','oracion','predicacion','lectura_ley','ley','lectura','otro') then raise exception 'Check the order of the service'; end if;
    v_person := nullif(x ->> 'person', '')::uuid;
    if v_person is not null and not exists (select 1 from public.people pe where pe.id = v_person and (pe.church_id = p_church or exists (select 1 from public.obreros o where o.person_id = pe.id))) then
      raise exception 'Choose someone from the list'; end if;
    select coalesce(jsonb_agg(left(btrim(r), 120)), '[]'::jsonb) into v_refs
      from (select r from jsonb_array_elements_text(case when jsonb_typeof(x -> 'refs') = 'array' then x -> 'refs' else '[]'::jsonb end) r where btrim(r) <> '' limit 20) q;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('kind', x ->> 'kind', 'text', nullif(left(btrim(x ->> 'text'), 200), ''),
      'person', v_person, 'name', case when v_person is not null then private.pname(v_person) else nullif(left(btrim(x ->> 'name'), 120), '') end, 'refs', v_refs)));
  end loop;
  return v_out;
end $function$;

do $$ declare f text; begin
  foreach f in array array['private.duty_label(text,text)','private.duty_place(uuid,uuid)','private.duty_clash(uuid,uuid,date,time,uuid)','private.duty_away(uuid,date)','private.duty_group(uuid,uuid,uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['public.duty_people(uuid,uuid)','public.duty_days(uuid,uuid,date,date)','public.duties_list(uuid,date,date)','public.duties_save(jsonb)','public.my_duties()','public.preacher_request_roles(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
