-- Marriages: a record like baptisms and presentations. Each spouse is a member (chosen from the list) or a name typed in
-- (someone from outside the church). The signed certificate with a QR code is added when signatures arrive (Obreros).
create table public.marriages (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  marriage_date date not null,
  spouse1_id uuid references public.people(id) on delete set null, spouse1_name text,
  spouse2_id uuid references public.people(id) on delete set null, spouse2_name text,
  officiant text, witness1 text, witness2 text, license_no text, place text, notes text,
  certificate_code text,
  removed_at timestamptz, removed_reason text,
  created_by uuid references auth.users(id), created_at timestamptz not null default now(),
  check (spouse1_id is not null or length(btrim(coalesce(spouse1_name, ''))) > 0),
  check (spouse2_id is not null or length(btrim(coalesce(spouse2_name, ''))) > 0),
  check (spouse1_id is null or spouse2_id is null or spouse1_id <> spouse2_id)
);
create index marriages_church on public.marriages(church_id, marriage_date desc);
create index marriages_spouse1 on public.marriages(spouse1_id);
create index marriages_spouse2 on public.marriages(spouse2_id);
alter table public.marriages enable row level security;
-- reads and writes only through the functions below

-- the name to show for a spouse: the member's current name, or the name typed in
create or replace function private.spouse_name(p_id uuid, p_name text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(case when p_id is not null then private.pname(p_id) end, nullif(btrim(p_name), ''), '—')
$$;

create or replace function public.marriage_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_old public.marriages; v_church uuid := nullif(p ->> 'church_id', '')::uuid;
  v_s1 uuid := nullif(p ->> 'spouse1_id', '')::uuid; v_s2 uuid := nullif(p ->> 'spouse2_id', '')::uuid;
  v_n1 text := nullif(btrim(p ->> 'spouse1_name'), ''); v_n2 text := nullif(btrim(p ->> 'spouse2_name'), ''); v_date date := nullif(p ->> 'marriage_date', '')::date;
begin
  if v_id is not null then
    select * into v_old from public.marriages where id = v_id and removed_at is null; if not found then raise exception 'Not found'; end if;
    v_church := v_old.church_id;
  end if;
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if v_date is null then raise exception 'Choose the date'; end if;
  if v_date > current_date then raise exception 'Record it after it happens'; end if;
  if v_s1 is null and v_n1 is null or v_s2 is null and v_n2 is null then raise exception 'Enter both spouses'; end if;
  if v_s1 is not null and v_s1 = v_s2 then raise exception 'Choose two different people'; end if;
  -- a member spouse may come from another church (the other church's records stay as they are), but must be someone this person can see
  if v_s1 is not null and not exists (select 1 from public.people x where x.id = v_s1 and private.can_read_org(x.church_id)) then raise exception 'Not allowed'; end if;
  if v_s2 is not null and not exists (select 1 from public.people x where x.id = v_s2 and private.can_read_org(x.church_id)) then raise exception 'Not allowed'; end if;
  if v_id is null then
    insert into public.marriages(church_id, marriage_date, spouse1_id, spouse2_id, spouse1_name, spouse2_name, created_by)
      values (v_church, v_date, v_s1, v_s2, case when v_s1 is null then v_n1 end, case when v_s2 is null then v_n2 end, auth.uid()) returning id into v_id;
  end if;
  update public.marriages set marriage_date = v_date, spouse1_id = v_s1, spouse2_id = v_s2,
    spouse1_name = case when v_s1 is null then v_n1 end, spouse2_name = case when v_s2 is null then v_n2 end,
    officiant = nullif(btrim(p ->> 'officiant'), ''), witness1 = nullif(btrim(p ->> 'witness1'), ''), witness2 = nullif(btrim(p ->> 'witness2'), ''),
    license_no = nullif(btrim(p ->> 'license_no'), ''), place = nullif(btrim(p ->> 'place'), ''), notes = nullif(btrim(p ->> 'notes'), '')
  where id = v_id;
  perform private.audit(case when v_old.id is null then 'marriage_add' else 'marriage_update' end, 'marriage', v_id,
    jsonb_build_object('organization_id', v_church, 'date', v_date, 'spouses', private.spouse_name(v_s1, v_n1) || ' y ' || private.spouse_name(v_s2, v_n2)));
  return v_id;
end $$;

-- a record entered by mistake: kept with the reason, no longer listed
create or replace function public.marriage_remove(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.marriages;
begin
  select * into v from public.marriages where id = p_id and removed_at is null; if not found then raise exception 'Not found'; end if;
  if not private.can_manage(v.church_id) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why'; end if;
  update public.marriages set removed_at = now(), removed_reason = btrim(p_reason) where id = p_id;
  perform private.audit('marriage_remove', 'marriage', p_id, jsonb_build_object('organization_id', v.church_id, 'reason', btrim(p_reason)));
end $$;

create or replace function public.marriages_list(p_org uuid, p_year int) returns table (id uuid, church_id uuid, church text, marriage_date date,
  spouse1_id uuid, spouse1 text, spouse2_id uuid, spouse2 text, officiant text, witness1 text, witness2 text, license_no text, place text, notes text, certificate_code text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select m.id, m.church_id, o.name, m.marriage_date, m.spouse1_id, private.spouse_name(m.spouse1_id, m.spouse1_name),
    m.spouse2_id, private.spouse_name(m.spouse2_id, m.spouse2_name), m.officiant, m.witness1, m.witness2, m.license_no, m.place, m.notes, m.certificate_code
  from public.marriages m join public.organizations o on o.id = m.church_id
  where m.removed_at is null and m.church_id in (select d from private.descendants(p_org) d) and (p_year is null or extract(year from m.marriage_date) = p_year)
  order by m.marriage_date desc;
end $$;

-- for a member's page: their marriages, wherever they were recorded
create or replace function public.person_marriages(p_person uuid) returns table (id uuid, marriage_date date, spouse_id uuid, spouse text, church text, place text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.people x where x.id = p_person and private.can_read_org(x.church_id)) then raise exception 'Not allowed'; end if;
  return query select m.id, m.marriage_date,
    case when m.spouse1_id = p_person then m.spouse2_id else m.spouse1_id end,
    case when m.spouse1_id = p_person then private.spouse_name(m.spouse2_id, m.spouse2_name) else private.spouse_name(m.spouse1_id, m.spouse1_name) end,
    o.name, m.place
  from public.marriages m join public.organizations o on o.id = m.church_id
  where m.removed_at is null and (m.spouse1_id = p_person or m.spouse2_id = p_person)
  order by m.marriage_date desc;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.marriage_save(jsonb)','public.marriage_remove(uuid,text)','public.marriages_list(uuid,int)','public.person_marriages(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
revoke execute on function private.spouse_name(uuid, text) from public, anon, authenticated;
