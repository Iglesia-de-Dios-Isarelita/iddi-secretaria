-- A Tesorero named in Secretaría asks for Finance access. Finance stays in charge: this only leaves a pending
-- Administración Local access for the church, which Finance's administrator approves or rejects (decide_invitation).
-- Called only by the from-secretaria Edge Function with Finance's service role, after Secretaría confirmed the request.
create or replace function private.norm_place(p text) returns text
language sql immutable as $$
  select btrim(regexp_replace(translate(lower(coalesce(p, '')), 'áéíóúüñàèìòù', 'aeiouunaeiou'), '^(administracion de la )?(zona )?', ''))
$$;

create or replace function public.secretaria_tesorero_request(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_email text := lower(btrim(coalesce(p ->> 'email', ''))); v_org uuid; v_n int; v_role uuid; a public.approved_email_addresses%rowtype;
  v_note text := left('Nombrado Tesorero en Secretaría' || coalesce(' por ' || nullif(btrim(p ->> 'requested_by'), ''), '') || ': ' || coalesce(p ->> 'name', ''), 300);
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('status', 'error', 'note', 'Correo no válido'); end if;
  if not exists (select 1 from public.approved_email_domains d where d.active and lower(d.domain) = split_part(v_email, '@', 2)) then
    return jsonb_build_object('status', 'error', 'note', 'El dominio del correo no está aprobado en Finanzas');
  end if;
  -- the Finance church: same locality name; when two places share it, the zone decides
  select count(*), min(o.id::text)::uuid into v_n, v_org
  from public.organizations o join public.localities l on l.id = o.locality_id join public.zones z on z.id = l.zone_id
  where o.kind = 'church' and o.active and l.active and private.norm_place(l.name) = private.norm_place(p ->> 'church')
    and (p ->> 'zone' is null or private.norm_place(z.name) = private.norm_place(p ->> 'zone')
         or (select count(*) from public.localities l2 where l2.active and private.norm_place(l2.name) = private.norm_place(p ->> 'church')) = 1);
  if v_n <> 1 then return jsonb_build_object('status', 'error', 'note', 'No se encontró la iglesia ' || coalesce(p ->> 'church', '') || ' en Finanzas'); end if;
  select id into v_role from public.roles where role = 'local_administration';
  select * into a from public.approved_email_addresses where lower(email) = v_email for update;
  if found then
    if a.active then return jsonb_build_object('status', 'ya_tiene', 'note', 'Ya tiene acceso a Finanzas'); end if;
    if a.approval_status = 'pending' then return jsonb_build_object('status', 'enviado', 'note', 'Ya estaba esperando aprobación en Finanzas'); end if;
    if exists (select 1 from public.user_profiles where lower(email) = v_email) then
      return jsonb_build_object('status', 'error', 'note', 'Ya tiene cuenta en Finanzas: el administrador debe reactivarla allí');
    end if;
    update public.approved_email_addresses set role_id = v_role, organization_id = v_org, active = false, approval_status = 'pending',
      requested_by = null, decided_by = null, decided_at = null, decision_note = v_note where id = a.id;
  else
    insert into public.approved_email_addresses(email, organization_id, role_id, active, approval_status, requested_by, decision_note)
    values (v_email, v_org, v_role, false, 'pending', null, v_note) returning * into a;
  end if;
  insert into public.audit_logs(actor_user_id, action, table_name, record_id, metadata)
  values (null, 'user_invite_from_secretaria', 'approved_email_addresses', a.id, jsonb_build_object('email', v_email, 'organization_id', v_org, 'name', p ->> 'name', 'requested_by', p ->> 'requested_by'));
  return jsonb_build_object('status', 'enviado', 'note', 'Esperando aprobación en Finanzas');
end $$;
revoke execute on function public.secretaria_tesorero_request(jsonb) from public, anon, authenticated;
grant execute on function public.secretaria_tesorero_request(jsonb) to service_role;
revoke execute on function private.norm_place(text) from public, anon, authenticated;
