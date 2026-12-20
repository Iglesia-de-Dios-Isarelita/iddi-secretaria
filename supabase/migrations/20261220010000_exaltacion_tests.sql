-- Exaltación (promotion to the next jerarquía) with a test. Decided 19 Dec 2026:
-- the local church only REQUESTS the exaltación; the zone reviews the obrero's file, visits the church, gives the
-- test and grades it, and that day shows the QR so the church answers the anonymous questions. Zone and national
-- officers build the tests, one or more per jerarquía (Ayuda, Diácono, Ministro). The two zone signatures need a
-- passed test.

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),          -- a zone or a country
  rank public.obrero_rank not null,                                             -- the jerarquía the test is for
  title text not null check (length(btrim(title)) between 3 and 160),
  instructions text check (instructions is null or length(instructions) <= 2000),
  questions jsonb not null,                                                     -- [{ "text": "...", "points": 10 }]
  pass_pct int not null default 70 check (pass_pct between 1 and 100),
  active boolean not null default true,
  created_by uuid references auth.users(id), created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists exams_org_rank on public.exams(organization_id, rank);

create table if not exists public.promotion_exams (
  promotion_id uuid primary key references public.promotions(id) on delete cascade,
  exam_id uuid not null references public.exams(id),
  scores jsonb not null,                                                        -- [8, 10, 5, …] points earned per question
  total numeric not null, max numeric not null, pct numeric not null, passed boolean not null,
  notes text check (notes is null or length(notes) <= 2000),
  graded_by uuid references auth.users(id), graded_name text, graded_at timestamptz not null default now()
);
alter table public.exams enable row level security;
alter table public.promotion_exams enable row level security;
-- reads and writes only through the functions below

-- officers of a zone or a country (or the Master Administrator) build its tests
create or replace function private.can_build_exams(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.organizations o where o.id = p_org and o.kind in ('zone','national'))
    and private.holds(p_org, array['encargado','suplente','secretario'])
$$;
-- who gives and grades the test for a church's obrero: its zone officers, or its country's
create or replace function private.can_grade_for(p_church uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.zone_admin_for(p_church) or private.holds(private.org_up(p_church, 'national'), array['encargado','suplente','secretario'])
$$;

create or replace function public.exam_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'organization_id', '')::uuid; v_old public.exams;
  v_q jsonb := coalesce(p -> 'questions', '[]'::jsonb); q jsonb; v_clean jsonb := '[]'::jsonb;
begin
  if v_id is not null then
    select * into v_old from public.exams where id = v_id; if not found then raise exception 'Not found'; end if;
    v_org := v_old.organization_id;
  end if;
  if v_org is null or not private.can_build_exams(v_org) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p ->> 'title', ''))) < 3 then raise exception 'Enter the title'; end if;
  if nullif(p ->> 'rank', '') is null or (p ->> 'rank') = 'laico' then raise exception 'Choose the jerarquía'; end if;
  if jsonb_typeof(v_q) <> 'array' then raise exception 'Add the questions'; end if;
  for q in select * from jsonb_array_elements(v_q) loop
    if length(btrim(coalesce(q ->> 'text', ''))) < 2 then continue; end if;
    if coalesce((q ->> 'points')::numeric, 0) <= 0 or (q ->> 'points')::numeric > 100 then raise exception 'Each question needs its points (1 to 100)'; end if;
    v_clean := v_clean || jsonb_build_object('text', left(btrim(q ->> 'text'), 1000), 'points', (q ->> 'points')::numeric);
  end loop;
  if jsonb_array_length(v_clean) = 0 then raise exception 'Add the questions'; end if;
  if jsonb_array_length(v_clean) > 80 then raise exception 'At most 80 questions'; end if;
  if v_id is null then
    insert into public.exams(organization_id, rank, title, questions, created_by) values (v_org, (p ->> 'rank')::public.obrero_rank, btrim(p ->> 'title'), v_clean, auth.uid()) returning id into v_id;
  end if;
  update public.exams set rank = (p ->> 'rank')::public.obrero_rank, title = btrim(p ->> 'title'), instructions = nullif(btrim(p ->> 'instructions'), ''),
    questions = v_clean, pass_pct = coalesce(nullif(p ->> 'pass_pct', '')::int, 70), active = coalesce((p ->> 'active')::boolean, true), updated_at = now()
  where id = v_id;
  perform private.audit(case when v_old.id is null then 'exam_add' else 'exam_update' end, 'exam', v_id, jsonb_build_object('organization_id', v_org, 'title', btrim(p ->> 'title'), 'rank', p ->> 'rank'));
  return v_id;
end $$;

-- the tests a person may see: those of the zones and countries they belong to or oversee
create or replace function public.exams_list(p_org uuid) returns table (id uuid, organization_id uuid, org_name text, org_kind text, rank public.obrero_rank,
  title text, instructions text, questions jsonb, pass_pct int, active boolean, max_points numeric, updated_at timestamptz, can_edit boolean, used int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select e.id, e.organization_id, o.name, o.kind::text, e.rank, e.title, e.instructions, e.questions, e.pass_pct, e.active,
    (select sum((x ->> 'points')::numeric) from jsonb_array_elements(e.questions) x), e.updated_at, private.can_build_exams(e.organization_id),
    (select count(*)::int from public.promotion_exams pe where pe.exam_id = e.id)
  from public.exams e join public.organizations o on o.id = e.organization_id
  where e.organization_id in (select private.ancestors(p_org)) or e.organization_id in (select d from private.descendants(p_org) d)
  order by e.rank, o.kind desc, e.title;
end $$;

-- grade the test the zone gave at the church: points per question; passes at the test's pass percentage
create or replace function public.promotion_grade(p_id uuid, p_exam uuid, p_scores jsonb, p_notes text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr public.promotions; e public.exams; v_total numeric := 0; v_max numeric := 0; i int; v_pts numeric; v_got numeric; v_pct numeric; v_pass boolean;
begin
  select * into pr from public.promotions where id = p_id;
  if not found or not private.can_grade_for(pr.church_id) or pr.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if pr.status not in ('review','visit') then raise exception 'That step is not possible now'; end if;
  select * into e from public.exams where id = p_exam and rank = pr.to_rank
    and organization_id in (private.org_up(pr.church_id, 'zone'), private.org_up(pr.church_id, 'national'));
  if not found then raise exception 'Choose the test for this jerarquía'; end if;
  if jsonb_typeof(p_scores) <> 'array' or jsonb_array_length(p_scores) <> jsonb_array_length(e.questions) then raise exception 'Grade every question'; end if;
  for i in 0 .. jsonb_array_length(e.questions) - 1 loop
    v_pts := (e.questions -> i ->> 'points')::numeric;
    v_got := nullif(p_scores ->> i, '')::numeric;
    if v_got is null or v_got < 0 or v_got > v_pts then raise exception 'Each grade must be between 0 and the question''s points'; end if;
    v_total := v_total + v_got; v_max := v_max + v_pts;
  end loop;
  v_pct := round(100 * v_total / v_max, 1); v_pass := v_pct >= e.pass_pct;
  insert into public.promotion_exams(promotion_id, exam_id, scores, total, max, pct, passed, notes, graded_by, graded_name)
  values (p_id, p_exam, p_scores, v_total, v_max, v_pct, v_pass, nullif(btrim(p_notes), ''), auth.uid(), private.my_name())
  on conflict (promotion_id) do update set exam_id = excluded.exam_id, scores = excluded.scores, total = excluded.total, max = excluded.max,
    pct = excluded.pct, passed = excluded.passed, notes = excluded.notes, graded_by = excluded.graded_by, graded_name = excluded.graded_name, graded_at = now();
  perform private.audit('promotion_grade', 'person', pr.person_id, jsonb_build_object('promotion', p_id, 'pct', v_pct, 'passed', v_pass));
  return jsonb_build_object('total', v_total, 'max', v_max, 'pct', v_pct, 'passed', v_pass, 'pass_pct', e.pass_pct);
end $$;

-- the zone's view of one exaltación now also carries the tests for its jerarquía and the grade
create or replace function public.promotion_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare pr public.promotions;
begin
  select * into pr from public.promotions where id = p_id;
  if not found or not private.can_read_org(pr.church_id) or pr.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  return to_jsonb(pr) || jsonb_build_object(
    'person', private.pname(pr.person_id), 'church', (select name from public.organizations where id = pr.church_id),
    'zone', (select name from public.organizations where id = private.org_up(pr.church_id, 'zone')),
    'requested_by_name', (select first_name || ' ' || last_name from public.people where user_id = pr.requested_by limit 1),
    'can_act', private.zone_admin_for(pr.church_id),
    'can_grade', private.can_grade_for(pr.church_id),
    'my_steps', (select coalesce(array_agg(p.title::text), '{}') from public.positions p where p.person_id = private.my_person() and p.end_date is null and p.organization_id = private.org_up(pr.church_id, 'zone')),
    'is_master', private.is_master(),
    'signatures', coalesce((select jsonb_agg(jsonb_build_object('step', s.step, 'name', s.signer_name, 'role', s.role_label, 'method', s.method, 'picture', s.picture, 'at', s.signed_at)) from public.signatures s where s.entity = 'promotion' and s.entity_id = p_id), '[]'),
    'feedback', case when private.zone_admin_for(pr.church_id) or private.has_power_above(private.org_up(pr.church_id, 'zone')) then
      coalesce((select jsonb_agg(jsonb_build_object('answers', f.answers, 'at', f.created_at) order by f.created_at) from public.promotion_feedback f where f.promotion_id = p_id), '[]') else null end,
    'exams', case when private.can_grade_for(pr.church_id) then coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'org_name', o.name, 'questions', e.questions,
        'instructions', e.instructions, 'pass_pct', e.pass_pct) order by o.kind desc, e.title)
      from public.exams e join public.organizations o on o.id = e.organization_id
      where e.active and e.rank = pr.to_rank and e.organization_id in (private.org_up(pr.church_id, 'zone'), private.org_up(pr.church_id, 'national'))), '[]') end,
    'grade', (select jsonb_build_object('exam_id', g.exam_id, 'title', e.title, 'scores', g.scores, 'total', g.total, 'max', g.max, 'pct', g.pct, 'passed', g.passed,
        'pass_pct', e.pass_pct, 'notes', g.notes, 'by', g.graded_name, 'at', g.graded_at)
      from public.promotion_exams g join public.exams e on e.id = g.exam_id where g.promotion_id = p_id),
    'certificate', (select jsonb_build_object('code', c.code, 'file_id', c.file_id, 'title', c.title, 'place', c.place, 'issued_at', c.issued_at)
      from public.certificates c where c.code = pr.certificate_code),
    'file', public.obrero_file(pr.person_id) - 'suspensions');
end $$;

-- the two zone signatures now need a passed test
create or replace function public.promotion_sign(p_id uuid, p_sig jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr public.promotions; v_zone uuid; v_step text; v_role text; v_n int; v_code text; v_acta text;
begin
  select * into pr from public.promotions where id = p_id for update;
  if not found or not private.zone_admin_for(pr.church_id) or pr.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if pr.status <> 'visit' then raise exception 'The visit must be done first'; end if;
  if not exists (select 1 from public.promotion_exams where promotion_id = p_id and passed) then raise exception 'The test must be passed first'; end if;
  v_zone := private.org_up(pr.church_id, 'zone');
  if private.holds(v_zone, array['secretario']) and not private.is_master() then v_step := 'zone_secretario'; v_role := 'Secretario de zona';
  elsif private.holds(v_zone, array['encargado','suplente']) and not private.is_master() then v_step := 'zone_encargado'; v_role := 'Encargado de zona';
  elsif private.is_master() then
    v_step := case when exists (select 1 from public.signatures where entity = 'promotion' and entity_id = p_id and step = 'zone_secretario') then 'zone_encargado' else 'zone_secretario' end;
    v_role := 'Administrador general';
  else raise exception 'Only the Secretario and the Encargado de zona sign promotions'; end if;
  perform private.sign('promotion', p_id, v_step, v_role, p_sig);
  select count(*) into v_n from public.signatures where entity = 'promotion' and entity_id = p_id and step in ('zone_secretario','zone_encargado');
  if v_n = 2 then
    v_code := private.new_code('IDDI');
    v_acta := 'ACT-' || to_char(now(), 'YYYY') || '-' || lpad(((select count(*) from public.promotions where acta_number like 'ACT-' || to_char(now(), 'YYYY') || '-%') + 1)::text, 3, '0');
    update public.promotions set status = 'approved', decided_at = now(), certificate_code = v_code, acta_number = v_acta where id = p_id;
    update public.obreros set rank = pr.to_rank, since = current_date where person_id = pr.person_id;
    insert into public.obrero_ranks(person_id, rank, from_date, promotion_id, note) values (pr.person_id, pr.to_rank, current_date, p_id, v_acta);
    insert into public.certificates(code, kind, person_id, person_name, title, place, issued_by, data)
      values (v_code, 'promotion', pr.person_id, private.pname(pr.person_id), 'Exaltación a ' || private.rank_label(pr.to_rank),
              (select name from public.organizations where id = pr.church_id) || ' · ' || (select name from public.organizations where id = v_zone), auth.uid(),
              jsonb_build_object('promotion', p_id, 'acta', v_acta, 'from', pr.from_rank, 'to', pr.to_rank));
    perform private.notify_person(pr.person_id, 'Exaltación aprobada', 'Su exaltación a ' || private.rank_label(pr.to_rank) || ' fue aprobada.', '#/expediente');
    perform private.notify_org(pr.church_id, 'Exaltación aprobada', private.pname(pr.person_id) || ' · ' || private.rank_label(pr.to_rank), '#/obreros/promociones/' || p_id);
    perform private.audit('promotion_approved', 'person', pr.person_id, jsonb_build_object('to', pr.to_rank, 'acta', v_acta));
  end if;
  return jsonb_build_object('step', v_step, 'approved', v_n = 2, 'code', v_code, 'acta', v_acta);
end $$;

-- people of a church who could be registered as obreros (active members who are not yet)
create or replace function public.obrero_candidates(p_church uuid) returns table (person_id uuid, name text, email text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_manage(p_church) then raise exception 'Not allowed'; end if;
  return query select pe.id, pe.first_name || ' ' || pe.last_name, pe.email from public.people pe
  where pe.church_id = p_church and pe.status = 'active' and not exists (select 1 from public.obreros o where o.person_id = pe.id)
  order by pe.last_name, pe.first_name;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.exam_save(jsonb)','public.exams_list(uuid)','public.promotion_grade(uuid,uuid,jsonb,text)','public.obrero_candidates(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
revoke execute on function private.can_build_exams(uuid), private.can_grade_for(uuid) from public, anon;
grant execute on function private.can_build_exams(uuid), private.can_grade_for(uuid) to authenticated;
