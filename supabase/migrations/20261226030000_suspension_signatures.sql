-- 25 Dec 2026 (owner): who signs a suspension.
--   USA: the zone proposes and signs; then BOTH the Secretario Nacional and the Encargado Nacional sign. It starts with the second one.
--   El Salvador (no zone officers): one national signature is enough, so it starts as soon as the Encargado or Secretario Nacional signs it.

-- what happens when a suspension starts
create or replace function private.suspension_start(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.suspensions;
begin
  update public.suspensions set status = 'active' where id = p_id and status = 'proposed' returning * into s;
  if s.id is null then raise exception 'Not found'; end if;
  update public.obreros set status = 'suspended' where person_id = s.person_id;
  update public.people set access_blocked_at = now(), access_blocked_reason = 'Suspensión', preaches = false where id = s.person_id;
  update public.preaching_assignments set status = 'cancelado', cancel_reason = 'Suspensión' where preacher_person = s.person_id and service_date >= current_date and status in ('pendiente','confirmado');
  perform private.notify_org(s.church_id, 'Obrero suspendido', private.pname(s.person_id) || ' no puede predicar mientras dure la suspensión.', '#/obreros/suspensiones');
  perform private.audit('suspension_active', 'person', s.person_id, '{}'::jsonb);
end $$;
revoke execute on function private.suspension_start(uuid) from public, anon, authenticated;

-- the national signature this person can still give (null = none)
create or replace function private.suspension_my_step(p_id uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select x.step from public.suspensions s cross join lateral (values ('national_secretario', array['secretario'], 1), ('national_encargado', array['encargado','suplente'], 2)) x(step, titles, k)
  where s.id = p_id and s.status = 'proposed' and s.person_id is distinct from private.my_person()
    and private.holds(private.org_up(s.church_id, 'national'), x.titles)
    and (private.is_master() or s.proposed_by is distinct from auth.uid())
    and not exists (select 1 from public.signatures g where g.entity = 'suspension' and g.entity_id = s.id and (g.step = x.step or (g.signer_user = auth.uid() and not private.is_master())))
  order by x.k limit 1
$$;
revoke execute on function private.suspension_my_step(uuid) from public, anon;
grant execute on function private.suspension_my_step(uuid) to authenticated;

create or replace function public.suspension_propose(p_person uuid, p_reason text, p_planned_end date, p_letter text, p_audience text, p_sig jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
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
  perform private.audit('suspension_propose', 'person', p_person, jsonb_build_object('reason', p_reason));
  if private.no_zone_officers(v_church) then
    perform private.sign('suspension', v_id, 'national', 'Nacional', p_sig);
    perform private.suspension_start(v_id);
  else
    perform private.sign('suspension', v_id, 'zone', 'Zona', p_sig);
    perform private.notify_org(private.org_up(v_church, 'national'), 'Suspensión por firmar', private.pname(p_person) || ' · ' || (select name from public.organizations where id = v_church) || ' · Firman el Secretario Nacional y el Encargado Nacional.', '#/obreros/suspensiones');
  end if;
  return v_id;
end $$;

create or replace function public.suspension_decide(p_id uuid, p_ok boolean, p_note text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.suspensions; v_nat uuid; v_step text; v_n int;
begin
  select * into s from public.suspensions where id = p_id and status = 'proposed' for update;
  if not found then raise exception 'Not found'; end if;
  v_nat := private.org_up(s.church_id, 'national');
  if not private.holds(v_nat, array['encargado','suplente','secretario']) or s.person_id = private.my_person() then raise exception 'Only the national level co-approves'; end if;
  if p_ok then
    v_step := private.suspension_my_step(p_id);
    if v_step is null then raise exception 'Another national officer must co-sign'; end if;
    perform private.sign('suspension', p_id, v_step, case v_step when 'national_secretario' then 'Secretario Nacional' else 'Encargado Nacional' end, p_sig);
    select count(*) into v_n from public.signatures where entity = 'suspension' and entity_id = p_id and step in ('national_secretario','national_encargado');
    if v_n < 2 then
      perform private.notify_org(v_nat, 'Falta una firma nacional', 'Suspensión de ' || private.pname(s.person_id) || ' · falta el ' || case v_step when 'national_secretario' then 'Encargado Nacional' else 'Secretario Nacional' end, '#/obreros/suspensiones');
      perform private.audit('suspension_sign', 'person', s.person_id, jsonb_build_object('step', v_step));
      return;
    end if;
    perform private.suspension_start(p_id);
  else
    if coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
    update public.suspensions set status = 'rejected', end_note = btrim(p_note), ended_at = now() where id = p_id;
    perform private.audit('suspension_rejected', 'person', s.person_id, jsonb_build_object('reason', p_note));
  end if;
  perform private.notify_org(private.zone_step_org(s.church_id), case when p_ok then 'Suspensión aprobada' else 'Suspensión no aprobada' end, private.pname(s.person_id), '#/obreros/suspensiones');
end $$;

create or replace function public.suspensions_list(p_org uuid) returns table (id uuid, person_id uuid, person text, church text, status text, start_date date, planned_end date, reason text, letter text, letter_audience text, signatures jsonb, can_co_approve boolean, can_end boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select s.id, s.person_id, private.pname(s.person_id), c.name, s.status, s.start_date, s.planned_end,
    case when private.zone_admin_for(s.church_id) or private.has_power_above(private.org_up(s.church_id, 'zone')) then s.reason end,
    case when private.zone_admin_for(s.church_id) or private.has_power_above(private.org_up(s.church_id, 'zone')) or private.can_manage(s.church_id) then s.letter end,
    s.letter_audience,
    coalesce((select jsonb_agg(jsonb_build_object('step', g.step, 'name', g.signer_name, 'role', g.role_label, 'at', g.signed_at) order by g.signed_at) from public.signatures g where g.entity = 'suspension' and g.entity_id = s.id), '[]'),
    private.suspension_my_step(s.id) is not null,
    s.status = 'active' and private.zone_admin_for(s.church_id)
  from public.suspensions s join public.organizations c on c.id = s.church_id
  where s.church_id in (select d from private.descendants(p_org) d) and s.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
  order by (s.status in ('proposed','active')) desc, s.proposed_at desc;
end $$;
