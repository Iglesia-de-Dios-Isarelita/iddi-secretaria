-- Naming a Tesorero in Secretaría asks Finance for his access. Finance's own function (from-secretaria) checks the request
-- here, with the person's own sign-in, and leaves a pending access in Finance that Finance's administrator approves.
-- Finance keeps the final say; Secretaría only remembers what Finance answered.
alter table public.positions add column if not exists finance_status text check (finance_status in ('enviado','ya_tiene','error')),
  add column if not exists finance_note text, add column if not exists finance_at timestamptz;

-- What Finance needs to know about one Tesorero, only for someone who manages that church.
create or replace function public.finance_link_payload(p_position uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare po public.positions; pe public.people; ch public.organizations; v_email text;
begin
  select * into po from public.positions where id = p_position and end_date is null;
  if not found or po.title <> 'tesorero' then raise exception 'Not found'; end if;
  select * into ch from public.organizations where id = po.organization_id;
  if ch.kind <> 'church' or not private.can_manage(ch.id) then raise exception 'Not allowed'; end if;
  select * into pe from public.people where id = po.person_id;
  v_email := lower(btrim(coalesce(nullif(po.contact_email, ''), pe.email, '')));
  if v_email = '' then raise exception 'The treasurer needs a church email first'; end if;
  return jsonb_build_object('position_id', po.id, 'email', v_email, 'name', pe.first_name || ' ' || pe.last_name,
    'church', ch.name, 'zone', (select o.name from private.ancestors(ch.id) a join public.organizations o on o.id = a where o.kind = 'zone' limit 1),
    'country', (select o.name from private.ancestors(ch.id) a join public.organizations o on o.id = a where o.kind = 'national' limit 1),
    'requested_by', private.pname(private.my_person()));
end $$;

-- Remember Finance's answer next to the position.
create or replace function public.finance_link_mark(p_position uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare po public.positions;
begin
  select * into po from public.positions where id = p_position and end_date is null and title = 'tesorero';
  if not found or not private.can_manage(po.organization_id) then raise exception 'Not allowed'; end if;
  if p_status not in ('enviado','ya_tiene','error') then raise exception 'Not allowed'; end if;
  update public.positions set finance_status = p_status, finance_note = left(nullif(btrim(p_note), ''), 300), finance_at = now() where id = p_position;
  perform private.audit('finance_link', 'position', p_position, jsonb_build_object('organization_id', po.organization_id, 'status', p_status, 'note', p_note));
end $$;

-- The board screen shows each Tesorero's Finance status.
create or replace function public.finance_links(p_church uuid) returns table (position_id uuid, finance_status text, finance_note text, finance_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.finance_status, p.finance_note, p.finance_at from public.positions p
  where p.organization_id = p_church and p.title = 'tesorero' and p.end_date is null and private.can_read_org(p_church)
$$;

do $$
declare f text;
begin
  foreach f in array array['public.finance_link_payload(uuid)','public.finance_link_mark(uuid,text,text)','public.finance_links(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
