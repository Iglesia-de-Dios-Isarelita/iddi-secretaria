-- Registro del culto, step by step (owner, 26 Dec 2026): superintendente, and the order of the service as it happened
-- (canto, oración, canto, oración, predicación, canto, lectura previa a la ley…) with who prayed or read and the verses.
alter table public.services add column if not exists superintendent_person uuid references public.people(id);
alter table public.services add column if not exists superintendent_name text;
alter table public.services add column if not exists program jsonb not null default '[]'::jsonb;

-- checks and tidies the steps; names are kept as they were that day
create or replace function private.service_program(p_church uuid, p_steps jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare x jsonb; v_out jsonb := '[]'::jsonb; v_person uuid; v_refs jsonb;
begin
  if p_steps is null or jsonb_typeof(p_steps) = 'null' then return null; end if;
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 60 then raise exception 'Check the order of the service'; end if;
  for x in select * from jsonb_array_elements(p_steps) loop
    if coalesce(x ->> 'kind', '') not in ('canto','oracion','predicacion','lectura_ley','lectura','otro') then raise exception 'Check the order of the service'; end if;
    v_person := nullif(x ->> 'person', '')::uuid;
    if v_person is not null and not exists (select 1 from public.people pe where pe.id = v_person and (pe.church_id = p_church or exists (select 1 from public.obreros o where o.person_id = pe.id))) then
      raise exception 'Choose someone from the list'; end if;
    select coalesce(jsonb_agg(left(btrim(r), 120)), '[]'::jsonb) into v_refs
      from (select r from jsonb_array_elements_text(case when jsonb_typeof(x -> 'refs') = 'array' then x -> 'refs' else '[]'::jsonb end) r where btrim(r) <> '' limit 20) q;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('kind', x ->> 'kind', 'text', nullif(left(btrim(x ->> 'text'), 200), ''),
      'person', v_person, 'name', case when v_person is not null then private.pname(v_person) else nullif(left(btrim(x ->> 'name'), 120), '') end, 'refs', v_refs)));
  end loop;
  return v_out;
end $$;

-- who can be chosen: the obreros of the church and its members. A society officer gets the church's obreros and his own group.
create or replace function public.service_people(p_church uuid, p_society uuid) returns table (id uuid, name text, is_obrero boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_record_service(p_church, p_society) and not private.can_read_org(p_church) then raise exception 'Not allowed'; end if;
  if p_society is not null and not exists (select 1 from public.organizations o where o.id = p_society and o.parent_id = p_church) then raise exception 'Not allowed'; end if;
  return query select pe.id, pe.first_name || ' ' || pe.last_name, o.person_id is not null
  from public.people pe left join public.obreros o on o.person_id = pe.id and o.status = 'active'
  where pe.church_id = p_church and pe.status = 'active'
    and (o.person_id is not null or private.can_read_org(p_church) or exists (select 1 from public.memberships m where m.person_id = pe.id and m.organization_id = p_society))
  order by 3 desc, 2;
end $$;

create or replace function public.service_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_church uuid := (p ->> 'church_id')::uuid; v_soc uuid := nullif(p ->> 'society_id', '')::uuid;
        v_old public.services; v_prog jsonb; c jsonb; i int := 0;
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
  v_prog := private.service_program(v_church, p -> 'program');
  if nullif(p ->> 'superintendent_person', '') is not null and not exists (select 1 from public.people where id = (p ->> 'superintendent_person')::uuid) then raise exception 'Choose someone from the list'; end if;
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
    title = nullif(btrim(p ->> 'title'), ''), topic = nullif(p ->> 'topic', ''), songs = case when v_prog is null then nullif(btrim(p ->> 'songs'), '') else (select string_agg(x ->> 'text', chr(10) order by n) from jsonb_array_elements(v_prog) with ordinality a(x, n) where x ->> 'kind' = 'canto') end,
    program = coalesce(v_prog, program),
    superintendent_person = case when p ? 'superintendent_person' then nullif(p ->> 'superintendent_person', '')::uuid else superintendent_person end,
    superintendent_name = case when not p ? 'superintendent_person' then superintendent_name when nullif(p ->> 'superintendent_person', '') is null then nullif(btrim(left(p ->> 'superintendent_name', 120)), '')
                               else private.pname((p ->> 'superintendent_person')::uuid) end,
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

drop function if exists public.services_list(uuid, date, date);
create or replace function public.services_list(p_org uuid, p_from date, p_to date)
returns table(id uuid, church_id uuid, church text, society_id uuid, society text, service_date date, service_time time, service_type text, preacher_person uuid, preacher text,
              title text, topic text, songs text, men int, women int, youth int, children int, visitors int, total int, notes text, presentation_file uuid, presentation_link text,
              citations jsonb, roll_taken boolean, roll_present int, roll_visitors int, can_edit boolean,
              superintendent_person uuid, superintendent text, program jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (private.can_read_org(p_org) or p_org in (select private.society_orgs())) then raise exception 'Not allowed'; end if;
  return query select s.id, s.church_id, c.name, s.society_id, so.name, s.service_date, s.service_time, s.service_type, s.preacher_person,
    coalesce(private.pname(s.preacher_person), s.preacher_name), s.title, s.topic, s.songs, s.men, s.women, s.youth, s.children, s.visitors,
    s.men + s.women + s.youth + s.children + s.visitors, s.notes, s.presentation_file, s.presentation_link,
    coalesce((select jsonb_agg(jsonb_build_object('reference', sc.reference, 'comment', sc.comment) order by sc.ord) from public.service_citations sc where sc.service_id = s.id), '[]'),
    k.service_id is not null, coalesce(k.present, 0), coalesce(k.visitors, 0), private.can_record_service(s.church_id, s.society_id),
    s.superintendent_person, coalesce(private.pname(s.superintendent_person), s.superintendent_name), s.program
  from public.services s join public.organizations c on c.id = s.church_id left join public.organizations so on so.id = s.society_id
  left join public.service_roll_taken k on k.service_id = s.id
  where (s.church_id in (select d from private.descendants(p_org) d) or s.society_id = p_org)
    and (private.can_read_org(s.church_id) or s.society_id in (select private.society_orgs()))
    and s.service_date between p_from and p_to
  order by s.service_date desc, s.service_time desc nulls last;
end $$;

do $$ begin
  revoke all on function private.service_program(uuid, jsonb) from public, anon;
  revoke all on function public.service_people(uuid, uuid), public.services_list(uuid, date, date), public.service_save(jsonb) from public, anon;
  grant execute on function public.service_people(uuid, uuid), public.services_list(uuid, date, date), public.service_save(jsonb) to authenticated;
end $$;
