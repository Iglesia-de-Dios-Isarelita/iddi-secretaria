-- 24 Dec 2026 (owner): El Salvador has no zone officers. Its zones only group churches; every step that the zone does
-- in the USA is done there by the Encargado Nacional or the Secretario Nacional (either one).
-- Also: only the local church requests an Exaltación, and "Pedir a Obrero" (a church asks its zone for a preacher).

-- ---------- which countries have no zone officers ----------
alter table public.organizations add column if not exists zone_officers boolean not null default true;
comment on column public.organizations.zone_officers is 'Countries only: false when its zones have no officers and the national administration does the zone steps';
update public.organizations set zone_officers = false where kind = 'national' and name ilike '%El Salvador%';

-- true for a zone (or anything under it) whose country has no zone officers
create or replace function private.no_zone_officers(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select not n.zone_officers from public.organizations n where n.id = private.org_up(p_org, 'national')), false)
$$;
-- who does the "zone" steps for a church: its zone, or its country when there are no zone officers
create or replace function private.zone_step_org(p_church uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select private.org_up(p_church, case when private.no_zone_officers(p_church) then 'national' else 'zone' end::public.org_kind)
$$;
create or replace function private.zone_admin_for(p_church uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.holds(private.zone_step_org(p_church), array['encargado','suplente','secretario'])
$$;
-- tests are built by zones that have officers, and by countries
create or replace function private.can_build_exams(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.organizations o where o.id = p_org and (o.kind = 'national' or (o.kind = 'zone' and not private.no_zone_officers(o.id))))
    and private.holds(p_org, array['encargado','suplente','secretario'])
$$;

-- ---------- the same functions as before, with the zone step sent to the right place ----------
CREATE OR REPLACE FUNCTION public.promotion_request(p_person uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o public.obreros; v_church uuid; v_id uuid;
begin
  select * into o from public.obreros where person_id = p_person;
  if not found then raise exception 'This person is not registered as an obrero'; end if;
  if o.status <> 'active' then raise exception 'A suspended obrero cannot be promoted'; end if;
  if private.next_rank(o.rank) is null then raise exception 'Already Ministro'; end if;
  select church_id into v_church from public.people where id = p_person;
  if not private.holds(v_church, array['encargado','suplente','secretario']) then raise exception 'Only the local church requests an Exaltación'; end if;
  if p_person = private.my_person() then raise exception 'You cannot request your own promotion'; end if;
  if exists (select 1 from public.promotions where person_id = p_person and status in ('requested','review','visit')) then raise exception 'There is already a promotion in progress'; end if;
  insert into public.promotions(person_id, church_id, from_rank, to_rank, reason, requested_by) values (p_person, v_church, o.rank, private.next_rank(o.rank), nullif(btrim(p_reason), ''), auth.uid()) returning id into v_id;
  perform private.notify_org(private.zone_step_org(v_church), 'Solicitud de Exaltación', private.pname(p_person) || ' · ' || private.rank_label(o.rank) || ' → ' || private.rank_label(private.next_rank(o.rank)), '#/obreros/promociones/' || v_id);
  perform private.audit('promotion_request', 'person', p_person, jsonb_build_object('reason', p_reason, 'to', private.next_rank(o.rank)));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.promotion_get(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    'my_steps', (select coalesce(array_agg(p.title::text), '{}') from public.positions p where p.person_id = private.my_person() and p.end_date is null and p.organization_id = private.zone_step_org(pr.church_id)),
    'is_master', private.is_master(),
    'step_level', case when private.no_zone_officers(pr.church_id) then 'national' else 'zone' end,
    'can_request', private.holds(pr.church_id, array['encargado','suplente','secretario']),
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
end $function$;

CREATE OR REPLACE FUNCTION public.promotion_sign(p_id uuid, p_sig jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare pr public.promotions; v_zone uuid; v_step text; v_role text; v_n int; v_code text; v_acta text; v_nat boolean; v_need int;
begin
  select * into pr from public.promotions where id = p_id for update;
  if not found or not private.zone_admin_for(pr.church_id) or pr.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if pr.status <> 'visit' then raise exception 'The visit must be done first'; end if;
  if not exists (select 1 from public.promotion_exams where promotion_id = p_id and passed) then raise exception 'The test must be passed first'; end if;
  v_nat := private.no_zone_officers(pr.church_id); v_need := case when v_nat then 1 else 2 end;
  v_zone := private.zone_step_org(pr.church_id);
  if v_nat then
    -- one national signature: the Encargado Nacional or the Secretario Nacional
    v_step := 'national';
    v_role := case when private.is_master() then 'Administrador general' when private.holds(v_zone, array['encargado','suplente']) then 'Encargado Nacional' else 'Secretario Nacional' end;
  elsif private.holds(v_zone, array['secretario']) and not private.is_master() then v_step := 'zone_secretario'; v_role := 'Secretario de zona';
  elsif private.holds(v_zone, array['encargado','suplente']) and not private.is_master() then v_step := 'zone_encargado'; v_role := 'Encargado de zona';
  elsif private.is_master() then
    v_step := case when exists (select 1 from public.signatures where entity = 'promotion' and entity_id = p_id and step = 'zone_secretario') then 'zone_encargado' else 'zone_secretario' end;
    v_role := 'Administrador general';
  else raise exception 'Only the Secretario and the Encargado de zona sign promotions'; end if;
  perform private.sign('promotion', p_id, v_step, v_role, p_sig);
  select count(*) into v_n from public.signatures where entity = 'promotion' and entity_id = p_id and step in ('zone_secretario','zone_encargado','national');
  if v_n >= v_need then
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
  return jsonb_build_object('step', v_step, 'approved', v_n >= v_need, 'code', v_code, 'acta', v_acta);
end $function$;

CREATE OR REPLACE FUNCTION public.suspension_propose(p_person uuid, p_reason text, p_planned_end date, p_letter text, p_audience text, p_sig jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_church uuid; v_id uuid;
begin
  select church_id into v_church from public.people where id = p_person;
  if v_church is null or not exists (select 1 from public.obreros where person_id = p_person) then raise exception 'This person is not registered as an obrero'; end if;
  if not private.zone_admin_for(v_church) then raise exception 'Only the zone proposes a suspension'; end if;
  if p_person = private.my_person() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  if exists (select 1 from public.suspensions where person_id = p_person and status in ('proposed','active')) then raise exception 'There is already a suspension in progress'; end if;
  insert into public.suspensions(person_id, church_id, reason, planned_end, letter, letter_audience, proposed_by)
  values (p_person, v_church, btrim(p_reason), p_planned_end, nullif(btrim(p_letter), ''), coalesce(p_audience, 'local_leaders'), auth.uid()) returning id into v_id;
  perform private.sign('suspension', v_id, 'zone', case when private.no_zone_officers(v_church) then 'Nacional' else 'Zona' end, p_sig);
  perform private.notify_org(private.org_up(v_church, 'national'), 'Suspensión por co-aprobar', private.pname(p_person) || ' · ' || (select name from public.organizations where id = v_church), '#/obreros/suspensiones');
  perform private.audit('suspension_propose', 'person', p_person, jsonb_build_object('reason', p_reason));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.suspension_decide(p_id uuid, p_ok boolean, p_note text, p_sig jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s public.suspensions; v_nat uuid;
begin
  select * into s from public.suspensions where id = p_id and status = 'proposed';
  if not found then raise exception 'Not found'; end if;
  v_nat := private.org_up(s.church_id, 'national');
  if not private.holds(v_nat, array['encargado','suplente','secretario']) then raise exception 'Only the national level co-approves'; end if;
  if p_ok and s.proposed_by = auth.uid() and not private.is_master() then raise exception 'Another national officer must co-sign'; end if;
  if p_ok then
    perform private.sign('suspension', p_id, 'national', 'Nacional', p_sig);
    update public.suspensions set status = 'active' where id = p_id;
    update public.obreros set status = 'suspended' where person_id = s.person_id;
    update public.people set access_blocked_at = now(), access_blocked_reason = 'Suspensión', preaches = false where id = s.person_id;
    update public.preaching_assignments set status = 'cancelado', cancel_reason = 'Suspensión' where preacher_person = s.person_id and service_date >= current_date and status in ('pendiente','confirmado');
    perform private.notify_org(s.church_id, 'Obrero suspendido', private.pname(s.person_id) || ' no puede predicar mientras dure la suspensión.', '#/obreros/suspensiones');
  else
    if coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
    update public.suspensions set status = 'rejected', end_note = btrim(p_note), ended_at = now() where id = p_id;
  end if;
  perform private.notify_org(private.zone_step_org(s.church_id), case when p_ok then 'Suspensión co-aprobada' else 'Suspensión no co-aprobada' end, private.pname(s.person_id), '#/obreros/suspensiones');
  perform private.audit(case when p_ok then 'suspension_active' else 'suspension_rejected' end, 'person', s.person_id, jsonb_build_object('reason', p_note));
end $function$;

CREATE OR REPLACE FUNCTION public.suspensions_list(p_org uuid)
 RETURNS TABLE(id uuid, person_id uuid, person text, church text, status text, start_date date, planned_end date, reason text, letter text, letter_audience text, signatures jsonb, can_co_approve boolean, can_end boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select s.id, s.person_id, private.pname(s.person_id), c.name, s.status, s.start_date, s.planned_end,
    case when private.zone_admin_for(s.church_id) or private.has_power_above(private.org_up(s.church_id, 'zone')) then s.reason end,
    case when private.zone_admin_for(s.church_id) or private.has_power_above(private.org_up(s.church_id, 'zone')) or private.can_manage(s.church_id) then s.letter end,
    s.letter_audience,
    coalesce((select jsonb_agg(jsonb_build_object('step', g.step, 'name', g.signer_name, 'at', g.signed_at)) from public.signatures g where g.entity = 'suspension' and g.entity_id = s.id), '[]'),
    s.status = 'proposed' and (private.is_master() or s.proposed_by is distinct from auth.uid()) and private.holds(private.org_up(s.church_id, 'national'), array['encargado','suplente','secretario']),
    s.status = 'active' and private.zone_admin_for(s.church_id)
  from public.suspensions s join public.organizations c on c.id = s.church_id
  where s.church_id in (select d from private.descendants(p_org) d) and s.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
  order by (s.status in ('proposed','active')) desc, s.proposed_at desc;
end $function$;

CREATE OR REPLACE FUNCTION public.salida_decide(p_id uuid, p_ok boolean, p_note text, p_sig jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s public.salidas;
begin
  select * into s from public.salidas where id = p_id and status = 'pending';
  if not found or not private.can_manage(s.church_id) or s.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  if p_ok then perform private.sign('salida', p_id, 'local', 'Secretaría local', p_sig); end if;
  update public.salidas set status = case when p_ok then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '') where id = p_id;
  perform private.notify_person(s.person_id, case when p_ok then 'Salida aprobada' else 'Salida no aprobada' end, to_char(s.from_date, 'DD/MM') || '–' || to_char(s.to_date, 'DD/MM') || coalesce(' · ' || nullif(btrim(p_note), ''), ''), '#/salidas');
  if p_ok then
    perform private.notify_org(private.zone_step_org(s.church_id), 'Salida de obrero', private.pname(s.person_id) || ' · ' || to_char(s.from_date, 'DD/MM') || '–' || to_char(s.to_date, 'DD/MM'), '#/obreros/salidas');
    if s.visiting_church is not null then perform private.notify_org(s.visiting_church, 'Visita de obrero', private.pname(s.person_id) || ' visitará la iglesia · ' || to_char(s.from_date, 'DD/MM') || '–' || to_char(s.to_date, 'DD/MM'), '#/obreros/salidas'); end if;
  end if;
  perform private.audit(case when p_ok then 'salida_approve' else 'salida_reject' end, 'person', s.person_id, jsonb_build_object('reason', p_note));
end $function$;

CREATE OR REPLACE FUNCTION public.move_request(p_person uuid, p_to uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_from uuid; v_self boolean; v_local boolean; v_id uuid;
begin
  select church_id into v_from from public.people where id = p_person;
  if v_from is null or not exists (select 1 from public.obreros where person_id = p_person) then raise exception 'This person is not registered as an obrero'; end if;
  if not exists (select 1 from public.organizations where id = p_to and kind = 'church' and active) or p_to = v_from then raise exception 'Choose the new church'; end if;
  v_self := p_person = private.my_person();
  v_local := private.holds(v_from, array['encargado','suplente','secretario']);
  if not (v_self or v_local) then raise exception 'Only the obrero, the Secretario local or the Encargado local start a move'; end if;
  if exists (select 1 from public.moves where person_id = p_person and status = 'pending') then raise exception 'There is already a move in progress'; end if;
  insert into public.moves(person_id, from_church, to_church, reason, requested_by, steps)
  values (p_person, v_from, p_to, nullif(btrim(p_reason), ''), auth.uid(), private.move_steps(v_from, p_to, v_local and not v_self)) returning id into v_id;
  if v_local and not v_self then
    update public.moves set steps = jsonb_set(steps, '{0}', steps -> 0 || jsonb_build_object('by_name', private.my_name(), 'at', now())) where id = v_id;
    perform private.notify_org(private.zone_step_org(v_from), 'Traslado por aprobar', private.pname(p_person), '#/obreros/salidas');
  else
    perform private.notify_org(v_from, 'Traslado por aprobar', private.pname(p_person), '#/obreros/salidas');
  end if;
  perform private.audit('move_request', 'person', p_person, jsonb_build_object('reason', p_reason, 'to', p_to));
  return v_id;
end $function$;

-- moves: a country without zone officers signs once, at the national level, in place of its zones
create or replace function private.move_steps(p_from uuid, p_to uuid, p_local_done boolean) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare zf uuid := private.org_up(p_from, 'zone'); zt uuid := private.org_up(p_to, 'zone'); nf uuid := private.org_up(p_from, 'national'); nt uuid := private.org_up(p_to, 'national');
  no_from boolean := private.no_zone_officers(p_from); no_to boolean := private.no_zone_officers(p_to); s jsonb := '[]';
begin
  s := s || jsonb_build_object('level', 'local', 'org', p_from, 'status', case when p_local_done then 'approved' else 'pending' end);
  if not no_from then s := s || jsonb_build_object('level', 'zone', 'org', zf, 'status', 'pending'); end if;
  if nf is distinct from nt then
    s := s || jsonb_build_object('level', 'national', 'org', nf, 'status', 'pending') || jsonb_build_object('level', 'national_new', 'org', nt, 'status', 'pending');
    if not no_to then s := s || jsonb_build_object('level', 'zone_new', 'org', zt, 'status', 'pending'); end if;
    s := s || jsonb_build_object('level', 'church_new', 'org', p_to, 'status', 'pending');
  elsif no_from then
    s := s || jsonb_build_object('level', 'national', 'org', nf, 'status', 'pending');
  elsif zf is distinct from zt then
    s := s || jsonb_build_object('level', 'zone_new', 'org', zt, 'status', 'pending');
  end if;
  return s;
end $$;

CREATE OR REPLACE FUNCTION public.position_assign(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_person uuid := (p ->> 'person_id')::uuid; v_org uuid := (p ->> 'organization_id')::uuid;
        v_title public.position_title := (p ->> 'title')::public.position_title; v_id uuid; v_kind public.org_kind; v_name text; v_nat uuid;
begin
  select kind into v_kind from public.organizations where id = v_org and active;
  if not found then raise exception 'Choose where'; end if;
  if not exists (select 1 from public.people where id = v_person and status = 'active') then raise exception 'Choose an active person'; end if;
  if v_kind = 'zone' and private.no_zone_officers(v_org) then raise exception 'This country has no zone officers'; end if;
  if v_title = 'suplente' and v_kind <> 'church' then raise exception 'A Suplente is named only for a church'; end if;
  if v_title = 'tesorero' and v_kind in ('society','department') then raise exception 'Not for a society'; end if;
  if v_title = 'lider' and v_kind not in ('society','department') then raise exception 'A Líder is named for a society or department'; end if;
  if not private.can_appoint(v_org, v_title) then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.positions where person_id = v_person and organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro') then
    raise exception 'That person already holds this position';
  end if;
  update public.positions set end_date = current_date, end_reason = 'Replaced'
  where organization_id = v_org and title = v_title and end_date is null and v_title <> 'otro';
  insert into public.positions(person_id, organization_id, title, custom_title, contact_email, is_public, appointed_by)
  values (v_person, v_org, v_title, nullif(btrim(p ->> 'custom_title'), ''), nullif(lower(p ->> 'contact_email'), ''),
          coalesce((p ->> 'is_public')::boolean, false), auth.uid())
  returning id into v_id;
  if v_kind = 'church' and v_title = 'encargado' then
    select first_name || ' ' || last_name into v_name from public.people where id = v_person;
    select a into v_nat from private.ancestors(v_org) a join public.organizations o on o.id = a where o.kind = 'national' limit 1;
    if v_nat is not null then
      insert into public.notifications(organization_id, title, body)
      values (v_nat, 'Nuevo Encargado local', v_name || ' fue nombrado Encargado de ' || (select name from public.organizations where id = v_org));
    end if;
  end if;
  perform private.audit('appoint', 'position', v_id, p);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.access_grant(p_person uuid, p_app text, p_org uuid, p_role text, p_note text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid; v_church uuid;
begin
  if not private.can_admin_access(p_org) then raise exception 'Not allowed'; end if;
  if private.no_zone_officers(p_org) and exists (select 1 from public.organizations where id = p_org and kind = 'zone') then raise exception 'This country has no zone officers'; end if;
  select church_id into v_church from public.people where id = p_person and status = 'active';
  if v_church is null then raise exception 'Choose an active person'; end if;
  if not private.can_read_person(p_person) and not private.is_master() then raise exception 'Not allowed'; end if;
  if p_app not in ('secretaria','obreros','congregacion') or p_role not in ('ayudante','lectura','usuario') then raise exception 'Choose the app and the kind of access'; end if;
  if p_app = 'secretaria' and p_role = 'usuario' then raise exception 'Choose the kind of access'; end if;
  if p_app <> 'secretaria' and p_role <> 'usuario' then p_role := 'usuario'; end if;
  if not exists (select 1 from public.people where id = p_person and email is not null) then raise exception 'This person needs a church email first'; end if;
  insert into public.app_access(person_id, app, organization_id, role, note, granted_by)
  values (p_person, p_app, p_org, p_role, nullif(btrim(p_note), ''), auth.uid()) returning id into v_id;
  perform private.audit('grant', 'access', v_id, jsonb_build_object('organization_id', p_org, 'person', p_person, 'app', p_app, 'role', p_role, 'reason', p_note));
  return v_id;
exception when unique_violation then raise exception 'This person already has that access';
end $function$;

CREATE OR REPLACE FUNCTION public.app_context()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'email', auth.jwt() ->> 'email',
    'is_master', private.is_master(),
    'reads_feedback', private.reads_feedback(),
    'prefs', (select jsonb_build_object('language', language, 'appearance', appearance, 'accent', accent) from public.user_preferences where user_id = auth.uid()),
    'person', (select jsonb_build_object('id', id, 'first_name', first_name, 'last_name', last_name, 'sex', sex, 'church_id', church_id, 'preaches', preaches)
               from public.people where id = private.my_person()),
    'obrero', (select jsonb_build_object('rank', rank, 'status', status) from public.obreros where person_id = private.my_person() and private.church_domain()),
    'positions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'custom_title', p.custom_title,
                      'organization_id', o.id, 'kind', o.kind, 'org_name', o.name, 'parent_id', o.parent_id) order by o.kind)
                    from public.positions p join public.organizations o on o.id = p.organization_id
                    where p.person_id = private.my_person() and p.end_date is null), '[]'::jsonb),
    'access', coalesce((select jsonb_agg(jsonb_build_object('app', a.app, 'role', a.role, 'organization_id', a.organization_id, 'org_name', o.name))
                    from public.app_access a join public.organizations o on o.id = a.organization_id
                    where a.person_id = private.my_person() and a.ended_at is null), '[]'::jsonb),
    'no_zone_officers', coalesce((select jsonb_agg(z.id) from public.organizations z join public.organizations n on n.id = z.parent_id where z.kind = 'zone' and not n.zone_officers), '[]'::jsonb),
    'manages_access', private.is_master() or exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                    and p.title in ('encargado','suplente','secretario') and exists (select 1 from public.organizations o where o.id = p.organization_id and o.kind in ('international','national','zone','church'))),
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'read_orgs', coalesce((select jsonb_agg(r) from (select distinct r from private.read_orgs() r) x), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb),
    'my_preaching', (select count(*) from public.preaching_assignments a where a.preacher_person = private.my_person() and a.service_date >= current_date and a.status in ('pendiente','confirmado')),
    'notices_unread', (select count(*) from public.person_notices n where n.person_id = private.my_person() and n.read_at is null))
$function$;

-- ---------- Pedir a Obrero: a church asks its zone (or its country, where there are no zone officers) for a preacher ----------
create table if not exists public.preacher_requests (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  service_date date not null, service_time time, service_type text not null default 'sabado',
  min_rank public.obrero_rank,                                          -- lowest jerarquía wanted, or any
  note text check (note is null or length(note) <= 500),
  status text not null default 'open' check (status in ('open','assigned','rejected','cancelled')),
  assignment_id uuid references public.preaching_assignments(id) on delete set null,
  requested_by uuid references auth.users(id), requested_name text, created_at timestamptz not null default now(),
  decided_name text, decided_at timestamptz, decision_note text
);
create index if not exists preacher_requests_church on public.preacher_requests(church_id, service_date);
create index if not exists preacher_requests_assignment on public.preacher_requests(assignment_id);
alter table public.preacher_requests enable row level security;
-- reads and writes only through the functions below

create or replace function public.preacher_request_create(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid := nullif(p ->> 'church_id', '')::uuid; v_date date := nullif(p ->> 'service_date', '')::date; v_time time := nullif(p ->> 'service_time', '')::time;
  v_type text := coalesce(nullif(p ->> 'service_type', ''), 'sabado'); v_id uuid;
begin
  if v_church is null or not private.can_manage(v_church) or not exists (select 1 from public.organizations where id = v_church and kind = 'church' and active) then raise exception 'Not allowed'; end if;
  if v_date is null or v_date < current_date then raise exception 'Choose a date from today on'; end if;
  if exists (select 1 from public.preaching_assignments a where a.church_id = v_church and a.service_date = v_date and a.service_type = v_type
             and a.service_time is not distinct from v_time and a.status in ('pendiente','confirmado')) then raise exception 'That service already has a preacher'; end if;
  if exists (select 1 from public.preacher_requests r where r.church_id = v_church and r.service_date = v_date and r.service_type = v_type
             and r.service_time is not distinct from v_time and r.status = 'open') then raise exception 'There is already a request for that service'; end if;
  insert into public.preacher_requests(church_id, service_date, service_time, service_type, min_rank, note, requested_by, requested_name)
  values (v_church, v_date, v_time, v_type, nullif(p ->> 'min_rank', '')::public.obrero_rank, nullif(btrim(p ->> 'note'), ''), auth.uid(), private.my_name()) returning id into v_id;
  perform private.notify_org(private.zone_step_org(v_church), 'Piden un obrero: ' || (select name from public.organizations where id = v_church), to_char(v_date, 'DD/MM/YYYY') || coalesce(' · ' || nullif(btrim(p ->> 'note'), ''), ''), '#/cultos/pedir-obrero');
  perform private.audit('preacher_request', 'organization', v_church, jsonb_build_object('date', v_date));
  return v_id;
end $$;

create or replace function public.preacher_requests_list(p_org uuid) returns table (id uuid, church_id uuid, church text, zone text, service_date date, service_time time, service_type text,
  min_rank public.obrero_rank, note text, status text, requested_name text, created_at timestamptz, preacher text, preacher_church text, answer_note text, decided_name text, decision_note text,
  approver text, can_decide boolean, can_cancel boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select r.id, r.church_id, c.name, (select name from public.organizations where id = private.org_up(r.church_id, 'zone')), r.service_date, r.service_time, r.service_type,
    r.min_rank, r.note,
    case when r.status = 'assigned' and a.status = 'confirmado' then 'confirmed' when r.status = 'assigned' then 'waiting' when r.status = 'open' and a.status = 'rechazado' then 'declined' else r.status end,
    r.requested_name, r.created_at, private.pname(a.preacher_person), (select pc.name from public.people pe join public.organizations pc on pc.id = pe.church_id where pe.id = a.preacher_person),
    a.answer_note, r.decided_name, r.decision_note, (select name from public.organizations where id = private.zone_step_org(r.church_id)),
    r.status = 'open' and r.service_date >= current_date and private.zone_admin_for(r.church_id),
    r.status in ('open','assigned') and r.service_date >= current_date and private.can_manage(r.church_id)
  from public.preacher_requests r join public.organizations c on c.id = r.church_id left join public.preaching_assignments a on a.id = r.assignment_id
  where r.church_id in (select d from private.descendants(p_org) d) and r.service_date >= current_date - 60
  order by (r.service_date >= current_date and r.status in ('open','assigned')) desc, (r.status = 'open') desc, r.service_date limit 300;
end $$;

-- every active obrero, nearest first, with what stops him that day
create or replace function public.preacher_request_candidates(p_id uuid) returns table (person_id uuid, name text, rank public.obrero_rank, church text, zone text, country text,
  near int, busy text, away boolean, upcoming int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare r public.preacher_requests;
begin
  select * into r from public.preacher_requests where id = p_id;
  if not found or not private.zone_admin_for(r.church_id) then raise exception 'Not allowed'; end if;
  return query select o.person_id, pe.first_name || ' ' || pe.last_name, o.rank, c.name, z.name, n.name,
    case when z.id = private.org_up(r.church_id, 'zone') then 0 when n.id = private.org_up(r.church_id, 'national') then 1 else 2 end,
    (select string_agg(c2.name, ', ') from public.preaching_assignments a join public.organizations c2 on c2.id = a.church_id
      where a.preacher_person = o.person_id and a.service_date = r.service_date and a.status in ('pendiente','confirmado')),
    exists (select 1 from public.preacher_unavailable u where u.person_id = o.person_id and r.service_date between u.from_date and u.to_date),
    (select count(*)::int from public.preaching_assignments a where a.preacher_person = o.person_id and a.service_date >= current_date and a.status in ('pendiente','confirmado'))
  from public.obreros o join public.people pe on pe.id = o.person_id join public.organizations c on c.id = pe.church_id
    left join public.organizations z on z.id = private.org_up(c.id, 'zone') left join public.organizations n on n.id = private.org_up(c.id, 'national')
  where o.status = 'active' and pe.status = 'active' and pe.preaches and (r.min_rank is null or o.rank >= r.min_rank)
  order by 7, pe.last_name, pe.first_name;
end $$;

create or replace function public.preacher_request_assign(p_id uuid, p_person uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.preacher_requests; v_church text; v_home uuid; v_aid uuid;
begin
  select * into r from public.preacher_requests where id = p_id for update;
  if not found or not private.zone_admin_for(r.church_id) then raise exception 'Not allowed'; end if;
  if r.status <> 'open' or r.service_date < current_date then raise exception 'That step is not possible now'; end if;
  perform 1 from public.obreros where person_id = p_person for update;      -- two officers cannot book him at once
  select pe.church_id into v_home from public.obreros o join public.people pe on pe.id = o.person_id
  where o.person_id = p_person and o.status = 'active' and pe.status = 'active' and pe.preaches and (r.min_rank is null or o.rank >= r.min_rank);
  if v_home is null then raise exception 'Choose who will preach'; end if;
  if exists (select 1 from public.preaching_assignments a where a.preacher_person = p_person and a.service_date = r.service_date and a.status in ('pendiente','confirmado')) then raise exception 'This preacher already has a preaching that day'; end if;
  if exists (select 1 from public.preacher_unavailable u where u.person_id = p_person and r.service_date between u.from_date and u.to_date) then raise exception 'This preacher is not available that day'; end if;
  if exists (select 1 from public.preaching_assignments a where a.church_id = r.church_id and a.service_date = r.service_date and a.service_type = r.service_type
             and a.service_time is not distinct from r.service_time and a.status in ('pendiente','confirmado')) then raise exception 'That service already has a preacher'; end if;
  select name into v_church from public.organizations where id = r.church_id;
  insert into public.preaching_assignments(church_id, service_date, service_time, service_type, preacher_person, note, requested_person)
  values (r.church_id, r.service_date, r.service_time, r.service_type, p_person, r.note, private.my_person()) returning id into v_aid;
  update public.preacher_requests set status = 'assigned', assignment_id = v_aid, decided_name = private.my_name(), decided_at = now(), decision_note = null where id = p_id;
  perform private.notify_person(p_person, 'Le piden predicar en ' || v_church, to_char(r.service_date, 'DD/MM/YYYY') || coalesce(' · ' || r.note, '') || '. Acepte o rechace en su Agenda.', '#/agenda');
  perform private.notify_org(r.church_id, 'Obrero asignado: ' || private.pname(p_person), to_char(r.service_date, 'DD/MM/YYYY') || ' · Falta que él acepte.', '#/cultos/pedir-obrero');
  if private.zone_step_org(v_home) is distinct from private.zone_step_org(r.church_id) then
    perform private.notify_org(private.zone_step_org(v_home), 'Un obrero suyo predicará en ' || v_church, private.pname(p_person) || ' · ' || to_char(r.service_date, 'DD/MM/YYYY'), '#/obreros/directorio-obreros');
  end if;
  perform private.audit('preacher_request_assign', 'organization', r.church_id, jsonb_build_object('date', r.service_date, 'preacher', private.pname(p_person)));
end $$;

create or replace function public.preacher_request_reject(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.preacher_requests;
begin
  select * into r from public.preacher_requests where id = p_id for update;
  if not found or not private.zone_admin_for(r.church_id) then raise exception 'Not allowed'; end if;
  if r.status <> 'open' then raise exception 'That step is not possible now'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.preacher_requests set status = 'rejected', decided_name = private.my_name(), decided_at = now(), decision_note = left(btrim(p_note), 500) where id = p_id;
  perform private.notify_org(r.church_id, 'No se pudo enviar un obrero', to_char(r.service_date, 'DD/MM/YYYY') || ' · ' || btrim(p_note), '#/cultos/pedir-obrero');
  perform private.audit('preacher_request_reject', 'organization', r.church_id, jsonb_build_object('date', r.service_date, 'reason', p_note));
end $$;

create or replace function public.preacher_request_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.preacher_requests;
begin
  select * into r from public.preacher_requests where id = p_id for update;
  if not found or not private.can_manage(r.church_id) then raise exception 'Not allowed'; end if;
  if r.status not in ('open','assigned') then raise exception 'That step is not possible now'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.preacher_requests set status = 'cancelled', decision_note = left(btrim(p_reason), 500), decided_name = private.my_name(), decided_at = now() where id = p_id;
  if exists (select 1 from public.preaching_assignments where id = r.assignment_id and status in ('pendiente','confirmado')) then perform public.preaching_cancel(r.assignment_id, p_reason); end if;
  perform private.notify_org(private.zone_step_org(r.church_id), 'Pedido de obrero cancelado: ' || (select name from public.organizations where id = r.church_id), to_char(r.service_date, 'DD/MM/YYYY') || ' · ' || btrim(p_reason), '#/cultos/pedir-obrero');
  perform private.audit('preacher_request_cancel', 'organization', r.church_id, jsonb_build_object('date', r.service_date, 'reason', p_reason));
end $$;

-- if the obrero cannot go (he says no, is suspended, or the date is taken off the calendar) the request opens again for another one
create or replace function private.preacher_request_reopen() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.preacher_requests;
begin
  if new.status in ('rechazado','cancelado') and old.status in ('pendiente','confirmado') then
    update public.preacher_requests set status = 'open' where assignment_id = new.id and status = 'assigned' returning * into r;
    if r.id is not null then
      perform private.notify_org(private.zone_step_org(r.church_id), 'Falta otro obrero: ' || (select name from public.organizations where id = r.church_id),
        to_char(r.service_date, 'DD/MM/YYYY') || ' · ' || private.pname(new.preacher_person) || ' no puede ir', '#/cultos/pedir-obrero');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists preacher_request_reopen on public.preaching_assignments;
create trigger preacher_request_reopen after update of status on public.preaching_assignments for each row execute function private.preacher_request_reopen();

do $$
declare f text;
begin
  foreach f in array array['public.preacher_request_create(jsonb)','public.preacher_requests_list(uuid)','public.preacher_request_candidates(uuid)','public.preacher_request_assign(uuid,uuid)',
    'public.preacher_request_reject(uuid,text)','public.preacher_request_cancel(uuid,text)','private.no_zone_officers(uuid)','private.zone_step_org(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
revoke execute on function private.preacher_request_reopen() from public, anon, authenticated;
