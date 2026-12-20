-- Release 2 — Obreros (applied from the 12 Dec draft, reviewed 19 Dec 2026 in the Obreros chat).
-- Applied live 20 Dec 2026 in four parts: release2_obreros_part1 … part4 (before release7-part2's migrations; they don't overlap).
-- Changes from the draft: keeps Congregación's sign-in and has_any_position (church email rule), keeps the files purposes
-- library/circular, uses person_notices (Release 7) for notices to one person, obreros must sign in with a church email,
-- registering an obrero turns on "Predica", a suspension turns it off and cancels pending preaching, certificate files.
-- certificates. Everything is checked here; the apps only show what each person may see.

create type public.obrero_rank as enum ('laico','ayuda','diacono','ministro');

create table public.obreros (
  person_id uuid primary key references public.people(id) on delete cascade,
  rank public.obrero_rank not null,
  since date not null default current_date,
  status text not null default 'active' check (status in ('active','suspended')),
  notes text,
  created_at timestamptz not null default now()
);
create table public.obrero_ranks (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  rank public.obrero_rank not null,
  from_date date not null,
  promotion_id uuid,
  note text,
  created_at timestamptz not null default now()
);
create index obrero_ranks_person on public.obrero_ranks(person_id, from_date desc);

-- signatures, same as Finance: drawn or typed, with date and time
create table public.signatures (
  id uuid primary key default gen_random_uuid(),
  entity text not null, entity_id uuid not null,
  step text not null,                                   -- e.g. 'zone_secretario', 'zone_encargado', 'national', 'local'
  signer_person uuid references public.people(id),
  signer_user uuid references auth.users(id),
  signer_name text not null, role_label text,
  method text not null check (method in ('drawn','typed')),
  picture text check (picture is null or (picture like 'data:image/jpeg;base64,%' and length(picture) < 200000)),
  signed_at timestamptz not null default now(),
  unique (entity, entity_id, step)
);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  church_id uuid not null references public.organizations(id),
  from_rank public.obrero_rank, to_rank public.obrero_rank not null,
  reason text,
  status text not null default 'requested' check (status in ('requested','review','visit','approved','rejected','cancelled')),
  requested_by uuid references auth.users(id), requested_at timestamptz not null default now(),
  review_notes text, visit_date date, visit_notes text,
  feedback_code text unique, feedback_questions jsonb,
  decided_at timestamptz, decision_note text,
  acta_number text, certificate_code text
);
create table public.promotion_feedback (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  answers jsonb not null,
  name text,                                             -- null = anonymous
  created_at timestamptz not null default now()
);

create table public.suspensions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  church_id uuid not null references public.organizations(id),
  reason text not null,
  start_date date not null default current_date, planned_end date,
  letter text, letter_audience text not null default 'local_leaders' check (letter_audience in ('all_obreros','local_leaders')),
  status text not null default 'proposed' check (status in ('proposed','active','ended','rejected')),
  proposed_by uuid references auth.users(id), proposed_at timestamptz not null default now(),
  ended_at timestamptz, end_note text
);

create table public.salidas (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  church_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('viaje','vacaciones','visita')),
  from_date date not null, to_date date not null check (to_date >= from_date),
  destination text, visiting_church uuid references public.organizations(id),
  note text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users(id), decided_at timestamptz, decision_note text
);

create table public.moves (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  from_church uuid not null references public.organizations(id),
  to_church uuid not null references public.organizations(id),
  reason text,
  requested_by uuid references auth.users(id), requested_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  steps jsonb not null,                                   -- [{level, org, status, by_name, at, note}]
  done_at timestamptz
);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind text not null check (kind in ('promotion','baptism','presentation')),
  person_id uuid references public.people(id) on delete set null,
  person_name text not null, title text not null, place text,
  issued_at timestamptz not null default now(), issued_by uuid references auth.users(id),
  data jsonb, file_id uuid references public.files(id), revoked_at timestamptz
);

-- obrero documents: the same files, with review by the Secretario local
alter table public.files add column if not exists doc_type text;
alter table public.files add column if not exists review_status text check (review_status in ('pending','approved','rejected'));
alter table public.files add column if not exists reviewed_by uuid references auth.users(id);
alter table public.files add column if not exists reviewed_at timestamptz;
alter table public.files add column if not exists review_note text;

-- notices for a place can carry a link
alter table public.notifications add column if not exists link text;

do $$ begin
  execute 'alter table public.obreros enable row level security';
  execute 'alter table public.obrero_ranks enable row level security';
  execute 'alter table public.signatures enable row level security';
  execute 'alter table public.promotions enable row level security';
  execute 'alter table public.promotion_feedback enable row level security';
  execute 'alter table public.suspensions enable row level security';
  execute 'alter table public.salidas enable row level security';
  execute 'alter table public.moves enable row level security';
  execute 'alter table public.certificates enable row level security';
end $$;
-- every read and write goes through the functions below

-- ---------- helpers ----------
create or replace function private.org_up(p_org uuid, p_kind public.org_kind) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select a from private.ancestors(p_org) a join public.organizations o on o.id = a where o.kind = p_kind limit 1
$$;
-- holds one of these titles exactly at this place (not above), or is the Master Administrator
create or replace function private.holds(p_org uuid, p_titles text[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
    and p.organization_id = p_org and p.title::text = any(p_titles))
$$;
create or replace function private.zone_admin_for(p_church uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.holds(private.org_up(p_church, 'zone'), array['encargado','suplente','secretario'])
$$;
create or replace function private.is_obrero() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.church_domain() and exists (select 1 from public.obreros where person_id = private.my_person())
$$;
create or replace function private.my_name() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select first_name || ' ' || last_name from public.people where id = private.my_person()), auth.jwt() ->> 'email')
$$;
create or replace function private.notify_org(p_org uuid, p_title text, p_body text, p_link text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.notifications(organization_id, title, body, link) select p_org, p_title, p_body, p_link where p_org is not null
$$;
create or replace function private.rank_label(r public.obrero_rank) returns text
language sql immutable as $$ select case r when 'laico' then 'Laico' when 'ayuda' then 'Ayuda' when 'diacono' then 'Diácono' else 'Ministro' end $$;
create or replace function private.new_code(p_prefix text) returns text
language sql volatile as $$ select p_prefix || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) $$;
grant execute on function private.org_up(uuid, public.org_kind), private.holds(uuid, text[]), private.zone_admin_for(uuid), private.is_obrero(), private.my_name() to authenticated;

-- a signature for one step of one record; the picture is a small JPEG made on the device
create or replace function private.sign(p_entity text, p_id uuid, p_step text, p_role text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_sig is null or (p_sig ->> 'method') not in ('drawn','typed') then raise exception 'Sign first'; end if;
  if (p_sig ->> 'method') = 'typed' and lower(btrim(p_sig ->> 'typed_name')) <> lower(btrim(private.my_name())) then raise exception 'The typed name does not match your profile'; end if;
  insert into public.signatures(entity, entity_id, step, signer_person, signer_user, signer_name, role_label, method, picture)
  values (p_entity, p_id, p_step, private.my_person(), auth.uid(), private.my_name(), p_role, p_sig ->> 'method', nullif(p_sig ->> 'picture', ''));
exception when unique_violation then raise exception 'This step is already signed';
end $$;

-- who may see obrero records: his church's administrators and the levels above; the obrero himself (his own)
create or replace function private.can_see_obrero(p_person uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_person = private.my_person() or exists (select 1 from public.people pe where pe.id = p_person and private.can_read_org(pe.church_id))
$$;

-- sign-in: active obreros may sign in (Obreros app) even without a position

-- ---------- obreros: register, list, directory ----------
create or replace function public.obrero_save(p_person uuid, p_rank public.obrero_rank, p_since date, p_notes text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid; v_old public.obreros;
begin
  select church_id into v_church from public.people where id = p_person and status = 'active';
  if v_church is null then raise exception 'Choose an active person'; end if;
  if not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  select * into v_old from public.obreros where person_id = p_person;
  if v_old.person_id is not null and v_old.rank <> p_rank and not private.zone_admin_for(v_church) then
    raise exception 'Only the zone changes a rank, through a promotion';
  end if;
  insert into public.obreros(person_id, rank, since, notes) values (p_person, p_rank, coalesce(p_since, current_date), nullif(btrim(p_notes), ''))
  on conflict (person_id) do update set rank = excluded.rank, since = excluded.since, notes = excluded.notes;
  if v_old.person_id is null or v_old.rank <> p_rank then
    insert into public.obrero_ranks(person_id, rank, from_date, note) values (p_person, p_rank, coalesce(p_since, current_date), case when v_old.person_id is null then 'Registro inicial' else 'Corrección de la zona' end);
  end if;
  update public.people set preaches = (select status = 'active' from public.obreros where person_id = p_person) where id = p_person;
  perform private.audit(case when v_old.person_id is null then 'obrero_add' else 'obrero_update' end, 'person', p_person, jsonb_build_object('rank', p_rank));
end $$;

create or replace function public.obreros_list(p_org uuid) returns table (
  person_id uuid, name text, church_id uuid, church text, rank public.obrero_rank, since date, status text, email text, phone text,
  pending_docs int, open_promotion text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select o.person_id, pe.first_name || ' ' || pe.last_name, pe.church_id, c.name, o.rank, o.since, o.status, pe.email, pe.phone,
    (select count(*)::int from public.files f where f.person_id = o.person_id and f.status = 'active' and f.review_status = 'pending'),
    (select pr.status from public.promotions pr where pr.person_id = o.person_id and pr.status in ('requested','review','visit') limit 1)
  from public.obreros o join public.people pe on pe.id = o.person_id join public.organizations c on c.id = pe.church_id
  where pe.church_id in (select d from private.descendants(p_org) d)
  order by pe.last_name, pe.first_name;
end $$;

-- Every obrero (and every administrator) can see who may preach: name, rank, church, active or suspended.
create or replace function public.obreros_directory(p_scope uuid default null) returns table (
  person_id uuid, name text, rank public.obrero_rank, church text, zone text, country text, status text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not (private.is_obrero() or private.has_any_position()) then raise exception 'Not allowed'; end if;
  return query select o.person_id, pe.first_name || ' ' || pe.last_name, o.rank, c.name,
    (select z.name from public.organizations z where z.id = private.org_up(c.id, 'zone')),
    (select n.name from public.organizations n where n.id = private.org_up(c.id, 'national')), o.status
  from public.obreros o join public.people pe on pe.id = o.person_id join public.organizations c on c.id = pe.church_id
  where p_scope is null or c.id in (select d from private.descendants(p_scope) d)
  order by pe.last_name, pe.first_name;
end $$;

-- one obrero's file: rank history, promotions, documents with review, suspensions, salidas, moves, certificates
create or replace function public.obrero_file(p_person uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_self boolean := p_person = private.my_person();
begin
  if not private.can_see_obrero(p_person) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'obrero', (select to_jsonb(o) from public.obreros o where o.person_id = p_person),
    'person', (select jsonb_build_object('id', id, 'name', first_name || ' ' || last_name, 'church_id', church_id, 'email', email, 'phone', phone) from public.people where id = p_person),
    'ranks', coalesce((select jsonb_agg(to_jsonb(r) order by r.from_date desc) from public.obrero_ranks r where r.person_id = p_person), '[]'),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'from_rank', pr.from_rank, 'to_rank', pr.to_rank, 'status', pr.status, 'requested_at', pr.requested_at,
        'decided_at', pr.decided_at, 'certificate_code', pr.certificate_code, 'acta_number', pr.acta_number) order by pr.requested_at desc) from public.promotions pr where pr.person_id = p_person), '[]'),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'doc_type', f.doc_type, 'size_bytes', f.size_bytes, 'created_at', f.created_at,
        'review_status', f.review_status, 'review_note', f.review_note) order by f.created_at desc) from public.files f where f.person_id = p_person and f.status = 'active' and f.purpose = 'person_document'), '[]'),
    'suspensions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'status', s.status, 'start_date', s.start_date, 'planned_end', s.planned_end, 'ended_at', s.ended_at,
        'reason', case when v_self and not private.zone_admin_for(s.church_id) then null else s.reason end) order by s.start_date desc) from public.suspensions s where s.person_id = p_person), '[]'),
    'salidas', coalesce((select jsonb_agg(to_jsonb(x) order by x.from_date desc) from (select id, kind, from_date, to_date, destination, status, decision_note,
        (select name from public.organizations where id = visiting_church) as visiting from public.salidas where person_id = p_person) x), '[]'),
    'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'status', m.status, 'to', (select name from public.organizations where id = m.to_church),
        'from', (select name from public.organizations where id = m.from_church), 'steps', (select jsonb_agg(e || jsonb_build_object('org_name', (select name from public.organizations where id = (e ->> 'org')::uuid))) from jsonb_array_elements(m.steps) e), 'requested_at', m.requested_at) order by m.requested_at desc) from public.moves m where m.person_id = p_person), '[]'),
    'certificates', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title, 'issued_at', c.issued_at, 'kind', c.kind, 'file_id', c.file_id) order by c.issued_at desc)
        from public.certificates c where c.person_id = p_person and c.revoked_at is null), '[]'));
end $$;

-- ---------- documents: obrero uploads (file_begin, purpose person_document), Secretario local reviews ----------
create or replace function public.document_set_type(p_file uuid, p_type text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file and status = 'active' and purpose = 'person_document';
  if not found or not (f.person_id = private.my_person() or private.can_manage(f.organization_id)) then raise exception 'Not allowed'; end if;
  update public.files set doc_type = nullif(btrim(p_type), ''),
    review_status = case when f.person_id = private.my_person() and exists (select 1 from public.obreros where person_id = f.person_id) then 'pending' else coalesce(review_status, 'approved') end
  where id = p_file;
  if f.person_id = private.my_person() then perform private.notify_org(f.organization_id, 'Documento por aprobar', private.pname(f.person_id) || ' subió «' || f.name || '».', '#/obreros/documentos'); end if;
end $$;
create or replace function public.documents_pending(p_org uuid) returns table (id uuid, person_id uuid, person text, church text, name text, doc_type text, size_bytes bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select f.id, f.person_id, private.pname(f.person_id), c.name, f.name, f.doc_type, f.size_bytes, f.created_at
  from public.files f join public.organizations c on c.id = f.organization_id
  where f.status = 'active' and f.review_status = 'pending' and f.organization_id in (select d from private.descendants(p_org) d) order by f.created_at;
end $$;
create or replace function public.document_review(p_file uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file and status = 'active' and review_status = 'pending';
  if not found or not private.can_manage(f.organization_id) then raise exception 'Not allowed'; end if;
  if f.person_id = private.my_person() then raise exception 'Someone else must approve your own documents'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.files set review_status = case when p_ok then 'approved' else 'rejected' end, reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(btrim(p_note), '') where id = p_file;
  perform private.notify_person(f.person_id, case when p_ok then 'Documento aprobado' else 'Documento no aprobado' end, f.name || coalesce(' · ' || nullif(btrim(p_note), ''), ''), '#/expediente');
  perform private.audit(case when p_ok then 'doc_approve' else 'doc_reject' end, 'file', p_file, jsonb_build_object('reason', p_note));
end $$;

-- ---------- promotions ----------
create or replace function private.next_rank(r public.obrero_rank) returns public.obrero_rank
language sql immutable as $$ select case r when 'laico' then 'ayuda'::public.obrero_rank when 'ayuda' then 'diacono' when 'diacono' then 'ministro' else null end $$;

create or replace function public.promotion_request(p_person uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.obreros; v_church uuid; v_id uuid;
begin
  select * into o from public.obreros where person_id = p_person;
  if not found then raise exception 'This person is not registered as an obrero'; end if;
  if o.status <> 'active' then raise exception 'A suspended obrero cannot be promoted'; end if;
  if private.next_rank(o.rank) is null then raise exception 'Already Ministro'; end if;
  select church_id into v_church from public.people where id = p_person;
  if not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if p_person = private.my_person() then raise exception 'You cannot request your own promotion'; end if;
  if exists (select 1 from public.promotions where person_id = p_person and status in ('requested','review','visit')) then raise exception 'There is already a promotion in progress'; end if;
  insert into public.promotions(person_id, church_id, from_rank, to_rank, reason, requested_by) values (p_person, v_church, o.rank, private.next_rank(o.rank), nullif(btrim(p_reason), ''), auth.uid()) returning id into v_id;
  perform private.notify_org(private.org_up(v_church, 'zone'), 'Solicitud de promoción', private.pname(p_person) || ' · ' || private.rank_label(o.rank) || ' → ' || private.rank_label(private.next_rank(o.rank)), '#/obreros/promociones/' || v_id);
  perform private.audit('promotion_request', 'person', p_person, jsonb_build_object('reason', p_reason, 'to', private.next_rank(o.rank)));
  return v_id;
end $$;

create or replace function public.promotions_list(p_org uuid) returns table (id uuid, person_id uuid, person text, church text, from_rank public.obrero_rank, to_rank public.obrero_rank,
  status text, requested_at timestamptz, visit_date date, signed text[], can_act boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select pr.id, pr.person_id, private.pname(pr.person_id), c.name, pr.from_rank, pr.to_rank, pr.status, pr.requested_at, pr.visit_date,
    coalesce((select array_agg(s.step) from public.signatures s where s.entity = 'promotion' and s.entity_id = pr.id), '{}'),
    private.zone_admin_for(pr.church_id) and pr.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
  from public.promotions pr join public.organizations c on c.id = pr.church_id
  where pr.church_id in (select d from private.descendants(p_org) d) and pr.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
  order by (pr.status in ('requested','review','visit')) desc, pr.requested_at desc;
end $$;

-- the zone's view of one promotion: file, steps, signatures and — never for the obrero — the church's feedback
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
    'my_steps', (select coalesce(array_agg(p.title::text), '{}') from public.positions p where p.person_id = private.my_person() and p.end_date is null and p.organization_id = private.org_up(pr.church_id, 'zone')),
    'is_master', private.is_master(),
    'signatures', coalesce((select jsonb_agg(jsonb_build_object('step', s.step, 'name', s.signer_name, 'role', s.role_label, 'method', s.method, 'picture', s.picture, 'at', s.signed_at)) from public.signatures s where s.entity = 'promotion' and s.entity_id = p_id), '[]'),
    'feedback', case when private.zone_admin_for(pr.church_id) or private.has_power_above(private.org_up(pr.church_id, 'zone')) then
      coalesce((select jsonb_agg(jsonb_build_object('answers', f.answers, 'name', f.name, 'at', f.created_at) order by f.created_at) from public.promotion_feedback f where f.promotion_id = p_id), '[]') else null end,
    'file', public.obrero_file(pr.person_id) - 'suspensions');
end $$;

create or replace function public.promotion_step(p_id uuid, p_action text, p_date date, p_notes text, p_questions jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr public.promotions;
begin
  select * into pr from public.promotions where id = p_id;
  if not found or not private.zone_admin_for(pr.church_id) then raise exception 'Not allowed'; end if;
  if pr.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if p_action = 'review' and pr.status = 'requested' then
    update public.promotions set status = 'review', review_notes = nullif(btrim(p_notes), '') where id = p_id;
  elsif p_action = 'visit' and pr.status in ('review','visit') then
    if p_date is null or p_date < current_date then raise exception 'Choose the day of the visit'; end if;
    update public.promotions set status = 'visit', visit_date = p_date, review_notes = coalesce(nullif(btrim(p_notes), ''), review_notes),
      feedback_code = coalesce(feedback_code, lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
      feedback_questions = coalesce(p_questions, feedback_questions, '["¿Cómo es su testimonio en la iglesia?","¿Cumple fielmente sus asignaciones?","¿Cómo trata a los hermanos?","¿Recomienda esta promoción?"]'::jsonb)
    where id = p_id;
  elsif p_action = 'visit_notes' and pr.status = 'visit' then
    update public.promotions set visit_notes = nullif(btrim(p_notes), '') where id = p_id;
  elsif p_action = 'reject' and pr.status in ('requested','review','visit') then
    if coalesce(btrim(p_notes), '') = '' then raise exception 'Enter the reason'; end if;
    update public.promotions set status = 'rejected', decided_at = now(), decision_note = btrim(p_notes) where id = p_id;
    perform private.notify_org(pr.church_id, 'Promoción no aprobada', private.pname(pr.person_id) || ' · ' || btrim(p_notes), '#/obreros/promociones/' || p_id);
  else raise exception 'That step is not possible now';
  end if;
  perform private.audit('promotion_' || p_action, 'person', pr.person_id, jsonb_build_object('reason', p_notes, 'promotion', p_id));
end $$;

-- Secretario de zona and Encargado de zona each sign; with both signatures the promotion is approved:
-- new rank, acta number and a certificate code (the PDF with its QR is made on the device and saved to Drive).
create or replace function public.promotion_sign(p_id uuid, p_sig jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr public.promotions; v_zone uuid; v_step text; v_role text; v_n int; v_code text; v_acta text;
begin
  select * into pr from public.promotions where id = p_id for update;
  if not found or not private.zone_admin_for(pr.church_id) or pr.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if pr.status <> 'visit' then raise exception 'The visit must be done first'; end if;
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
      values (v_code, 'promotion', pr.person_id, private.pname(pr.person_id), 'Nombramiento de ' || private.rank_label(pr.to_rank),
              (select name from public.organizations where id = pr.church_id) || ' · ' || (select name from public.organizations where id = v_zone), auth.uid(),
              jsonb_build_object('promotion', p_id, 'acta', v_acta, 'from', pr.from_rank, 'to', pr.to_rank));
    perform private.notify_person(pr.person_id, 'Promoción aprobada', 'Su nombramiento como ' || private.rank_label(pr.to_rank) || ' fue aprobado.', '#/expediente');
    perform private.notify_org(pr.church_id, 'Promoción aprobada', private.pname(pr.person_id) || ' · ' || private.rank_label(pr.to_rank), '#/obreros/promociones/' || p_id);
    perform private.audit('promotion_approved', 'person', pr.person_id, jsonb_build_object('to', pr.to_rank, 'acta', v_acta));
  end if;
  return jsonb_build_object('step', v_step, 'approved', v_n = 2, 'code', v_code, 'acta', v_acta);
end $$;

-- the certificate PDF made on the device is saved to Drive (file_begin/file_finish, purpose 'certificate') and linked here
create or replace function public.certificate_attach(p_code text, p_file uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.certificates; v_church uuid;
begin
  select * into c from public.certificates where code = p_code;
  if not found then raise exception 'Not found'; end if;
  select church_id into v_church from public.people where id = c.person_id;
  if not (private.can_manage(v_church) or private.zone_admin_for(v_church)) then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.files where id = p_file and purpose = 'certificate' and person_id = c.person_id and status = 'active') then raise exception 'Not found'; end if;
  update public.certificates set file_id = p_file where code = p_code;
end $$;

-- public: anyone scanning the QR sees whether the certificate is real (no other personal data)
create or replace function public.certificate_verify(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select jsonb_build_object('valid', revoked_at is null, 'title', title, 'person', person_name, 'place', place, 'issued_at', issued_at, 'kind', kind)
    from public.certificates where code = upper(btrim(p_code))), jsonb_build_object('valid', false, 'missing', true))
$$;

-- public: the one-day feedback form reached by the QR code at the visit
create or replace function public.feedback_form(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select jsonb_build_object('open', pr.status = 'visit' and pr.visit_date = (now() at time zone 'America/Los_Angeles')::date,
      'date', pr.visit_date, 'church', (select name from public.organizations where id = pr.church_id),
      'obrero', private.pname(pr.person_id), 'to_rank', private.rank_label(pr.to_rank), 'questions', pr.feedback_questions)
    from public.promotions pr where pr.feedback_code = lower(btrim(p_code))), jsonb_build_object('open', false, 'missing', true))
$$;
create or replace function public.feedback_submit(p_code text, p_answers jsonb, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr public.promotions;
begin
  select * into pr from public.promotions where feedback_code = lower(btrim(p_code));
  if not found or pr.status <> 'visit' or pr.visit_date <> (now() at time zone 'America/Los_Angeles')::date then raise exception 'This form is closed'; end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 20 or length(p_answers::text) > 8000 then raise exception 'Too long'; end if;
  if (select count(*) from public.promotion_feedback where promotion_id = pr.id) >= 500 then raise exception 'This form is closed'; end if;
  insert into public.promotion_feedback(promotion_id, answers, name) values (pr.id, p_answers, null);  -- always anonymous (19 Dec)
end $$;

-- ---------- suspensions: the zone proposes and signs, the national level co-signs; then he cannot preach or sign in ----------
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
  perform private.sign('suspension', v_id, 'zone', 'Zona', p_sig);
  perform private.notify_org(private.org_up(v_church, 'national'), 'Suspensión por co-aprobar', private.pname(p_person) || ' · ' || (select name from public.organizations where id = v_church), '#/obreros/suspensiones');
  perform private.audit('suspension_propose', 'person', p_person, jsonb_build_object('reason', p_reason));
  return v_id;
end $$;

create or replace function public.suspension_decide(p_id uuid, p_ok boolean, p_note text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.suspensions; v_nat uuid;
begin
  select * into s from public.suspensions where id = p_id and status = 'proposed';
  if not found then raise exception 'Not found'; end if;
  v_nat := private.org_up(s.church_id, 'national');
  if not private.holds(v_nat, array['encargado','suplente','secretario']) then raise exception 'Only the national level co-approves'; end if;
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
  perform private.notify_org(private.org_up(s.church_id, 'zone'), case when p_ok then 'Suspensión co-aprobada' else 'Suspensión no co-aprobada' end, private.pname(s.person_id), '#/obreros/suspensiones');
  perform private.audit(case when p_ok then 'suspension_active' else 'suspension_rejected' end, 'person', s.person_id, jsonb_build_object('reason', p_note));
end $$;

create or replace function public.suspension_end(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.suspensions;
begin
  select * into s from public.suspensions where id = p_id and status = 'active';
  if not found or not private.zone_admin_for(s.church_id) then raise exception 'Not allowed'; end if;
  update public.suspensions set status = 'ended', ended_at = now(), end_note = nullif(btrim(p_note), '') where id = p_id;
  update public.obreros set status = 'active' where person_id = s.person_id;
  update public.people set access_blocked_at = null, access_blocked_reason = null where id = s.person_id and access_blocked_reason = 'Suspensión';
  update public.people set preaches = true where id = s.person_id;
  perform private.notify_person(s.person_id, 'Suspensión terminada', 'Puede volver a predicar y a entrar a las apps.', '#/inicio');
  perform private.notify_org(s.church_id, 'Suspensión terminada', private.pname(s.person_id), '#/obreros/suspensiones');
  perform private.audit('suspension_end', 'person', s.person_id, jsonb_build_object('reason', p_note));
end $$;

create or replace function public.suspensions_list(p_org uuid) returns table (id uuid, person_id uuid, person text, church text, status text, start_date date, planned_end date,
  reason text, letter text, letter_audience text, signatures jsonb, can_co_approve boolean, can_end boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select s.id, s.person_id, private.pname(s.person_id), c.name, s.status, s.start_date, s.planned_end,
    case when private.zone_admin_for(s.church_id) or private.has_power_above(private.org_up(s.church_id, 'zone')) then s.reason end,
    case when private.zone_admin_for(s.church_id) or private.has_power_above(private.org_up(s.church_id, 'zone')) or private.can_manage(s.church_id) then s.letter end,
    s.letter_audience,
    coalesce((select jsonb_agg(jsonb_build_object('step', g.step, 'name', g.signer_name, 'at', g.signed_at)) from public.signatures g where g.entity = 'suspension' and g.entity_id = s.id), '[]'),
    s.status = 'proposed' and private.holds(private.org_up(s.church_id, 'national'), array['encargado','suplente','secretario']),
    s.status = 'active' and private.zone_admin_for(s.church_id)
  from public.suspensions s join public.organizations c on c.id = s.church_id
  where s.church_id in (select d from private.descendants(p_org) d) and s.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
  order by (s.status in ('proposed','active')) desc, s.proposed_at desc;
end $$;
-- the official letter for obreros: all obreros see it when the zone chose so
create or replace function public.suspension_letters() returns table (person text, church text, start_date date, letter text)
language sql stable security definer set search_path = public, pg_temp as $$
  select private.pname(s.person_id), c.name, s.start_date, s.letter from public.suspensions s join public.organizations c on c.id = s.church_id
  where s.status = 'active' and s.letter is not null and s.letter_audience = 'all_obreros' and (private.is_obrero() or private.has_any_position())
$$;

-- ---------- Notificar Salida (only the obrero sends it) ----------
create or replace function public.salida_create(p_kind text, p_from date, p_to date, p_destination text, p_visiting uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person(); v_church uuid; v_id uuid;
begin
  if v_me is null or not exists (select 1 from public.obreros where person_id = v_me and status = 'active') then raise exception 'Only an active obrero sends Notificar Salida'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Choose the dates'; end if;
  if p_from < current_date then raise exception 'The dates must be today or later'; end if;
  if p_kind = 'visita' and p_visiting is null then raise exception 'Choose the church you will visit'; end if;
  select church_id into v_church from public.people where id = v_me;
  insert into public.salidas(person_id, church_id, kind, from_date, to_date, destination, visiting_church, note)
  values (v_me, v_church, p_kind, p_from, p_to, nullif(btrim(p_destination), ''), p_visiting, nullif(btrim(p_note), '')) returning id into v_id;
  perform private.notify_org(v_church, 'Notificar Salida', private.pname(v_me) || ' · ' || to_char(p_from, 'DD/MM') || '–' || to_char(p_to, 'DD/MM'), '#/obreros/salidas');
  return v_id;
end $$;
create or replace function public.salida_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.salidas set status = 'cancelled' where id = p_id and person_id = private.my_person() and status in ('pending','approved') and from_date >= current_date;
  if not found then raise exception 'Not allowed'; end if;
end $$;
create or replace function public.salida_decide(p_id uuid, p_ok boolean, p_note text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.salidas;
begin
  select * into s from public.salidas where id = p_id and status = 'pending';
  if not found or not private.can_manage(s.church_id) or s.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  if p_ok then perform private.sign('salida', p_id, 'local', 'Secretaría local', p_sig); end if;
  update public.salidas set status = case when p_ok then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '') where id = p_id;
  perform private.notify_person(s.person_id, case when p_ok then 'Salida aprobada' else 'Salida no aprobada' end, to_char(s.from_date, 'DD/MM') || '–' || to_char(s.to_date, 'DD/MM') || coalesce(' · ' || nullif(btrim(p_note), ''), ''), '#/salidas');
  if p_ok then
    perform private.notify_org(private.org_up(s.church_id, 'zone'), 'Salida de obrero', private.pname(s.person_id) || ' · ' || to_char(s.from_date, 'DD/MM') || '–' || to_char(s.to_date, 'DD/MM'), '#/obreros/salidas');
    if s.visiting_church is not null then perform private.notify_org(s.visiting_church, 'Visita de obrero', private.pname(s.person_id) || ' visitará la iglesia · ' || to_char(s.from_date, 'DD/MM') || '–' || to_char(s.to_date, 'DD/MM'), '#/obreros/salidas'); end if;
  end if;
  perform private.audit(case when p_ok then 'salida_approve' else 'salida_reject' end, 'person', s.person_id, jsonb_build_object('reason', p_note));
end $$;
create or replace function public.salidas_list(p_org uuid) returns table (id uuid, person_id uuid, person text, church text, kind text, from_date date, to_date date,
  destination text, visiting text, note text, status text, can_decide boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select s.id, s.person_id, private.pname(s.person_id), c.name, s.kind, s.from_date, s.to_date, s.destination,
    (select name from public.organizations where id = s.visiting_church), s.note, s.status,
    s.status = 'pending' and private.can_manage(s.church_id) and s.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
  from public.salidas s join public.organizations c on c.id = s.church_id
  where (s.church_id in (select d from private.descendants(p_org) d) or s.visiting_church in (select d from private.descendants(p_org) d)) and s.status <> 'cancelled'
  order by (s.status = 'pending') desc, s.from_date desc limit 300;
end $$;

-- ---------- moves (traslados) ----------
create or replace function private.move_steps(p_from uuid, p_to uuid, p_local_done boolean) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare zf uuid := private.org_up(p_from, 'zone'); zt uuid := private.org_up(p_to, 'zone'); nf uuid := private.org_up(p_from, 'national'); nt uuid := private.org_up(p_to, 'national');
  s jsonb := '[]';
begin
  s := s || jsonb_build_object('level', 'local', 'org', p_from, 'status', case when p_local_done then 'approved' else 'pending' end);
  s := s || jsonb_build_object('level', 'zone', 'org', zf, 'status', 'pending');
  if nf is distinct from nt then
    s := s || jsonb_build_object('level', 'national', 'org', nf, 'status', 'pending') || jsonb_build_object('level', 'national_new', 'org', nt, 'status', 'pending')
           || jsonb_build_object('level', 'zone_new', 'org', zt, 'status', 'pending') || jsonb_build_object('level', 'church_new', 'org', p_to, 'status', 'pending');
  elsif zf is distinct from zt then
    s := s || jsonb_build_object('level', 'zone_new', 'org', zt, 'status', 'pending');
  end if;
  return s;
end $$;
create or replace function public.move_request(p_person uuid, p_to uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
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
    perform private.notify_org(private.org_up(v_from, 'zone'), 'Traslado por aprobar', private.pname(p_person), '#/obreros/salidas');
  else
    perform private.notify_org(v_from, 'Traslado por aprobar', private.pname(p_person), '#/obreros/salidas');
  end if;
  perform private.audit('move_request', 'person', p_person, jsonb_build_object('reason', p_reason, 'to', p_to));
  return v_id;
end $$;
create or replace function public.move_decide(p_id uuid, p_ok boolean, p_note text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.moves; i int; st jsonb; v_next jsonb;
begin
  select * into m from public.moves where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Not found'; end if;
  select k - 1, e into i, st from jsonb_array_elements(m.steps) with ordinality as x(e, k) where e ->> 'status' = 'pending' order by k limit 1;
  if st is null then raise exception 'Not found'; end if;
  if not private.holds((st ->> 'org')::uuid, array['encargado','suplente','secretario']) or m.person_id = private.my_person() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  if p_ok then perform private.sign('move', p_id, st ->> 'level', st ->> 'level', p_sig); end if;
  update public.moves set steps = jsonb_set(steps, array[i::text], st || jsonb_build_object('status', case when p_ok then 'approved' else 'rejected' end, 'by_name', private.my_name(), 'at', now(), 'note', nullif(btrim(p_note), '')))
  where id = p_id returning * into m;
  if not p_ok then
    update public.moves set status = 'rejected', done_at = now() where id = p_id;
    perform private.notify_person(m.person_id, 'Traslado no aprobado', btrim(p_note), '#/traslado');
  else
    select e into v_next from jsonb_array_elements(m.steps) e where e ->> 'status' = 'pending' limit 1;
    if v_next is null then
      update public.moves set status = 'approved', done_at = now() where id = p_id;
      update public.people set church_id = m.to_church, family_id = null where id = m.person_id;
      delete from public.memberships where person_id = m.person_id;
      perform private.notify_person(m.person_id, 'Traslado aprobado', 'Su nueva iglesia: ' || (select name from public.organizations where id = m.to_church), '#/traslado');
      perform private.notify_org(m.to_church, 'Nuevo obrero en la iglesia', private.pname(m.person_id), '#/obreros/directorio-obreros');
    else
      perform private.notify_org((v_next ->> 'org')::uuid, 'Traslado por aprobar', private.pname(m.person_id), '#/obreros/salidas');
    end if;
  end if;
  perform private.audit(case when p_ok then 'move_step' else 'move_reject' end, 'person', m.person_id, jsonb_build_object('reason', p_note, 'step', st ->> 'level'));
end $$;
create or replace function public.moves_list(p_org uuid) returns table (id uuid, person_id uuid, person text, from_church text, to_church text, reason text, status text,
  steps jsonb, requested_at timestamptz, can_decide boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select m.id, m.person_id, private.pname(m.person_id), (select name from public.organizations where id = m.from_church), (select name from public.organizations where id = m.to_church),
    m.reason, m.status,
    (select jsonb_agg(e || jsonb_build_object('org_name', (select name from public.organizations where id = (e ->> 'org')::uuid))) from jsonb_array_elements(m.steps) e),
    m.requested_at,
    m.status = 'pending' and m.person_id <> coalesce(private.my_person(), '00000000-0000-0000-0000-000000000000'::uuid)
      and private.holds((select (e ->> 'org')::uuid from jsonb_array_elements(m.steps) e where e ->> 'status' = 'pending' limit 1), array['encargado','suplente','secretario'])
  from public.moves m
  where m.from_church in (select d from private.descendants(p_org) d) or m.to_church in (select d from private.descendants(p_org) d)
     or exists (select 1 from jsonb_array_elements(m.steps) e where (e ->> 'org')::uuid in (select d from private.descendants(p_org) d))
  order by (m.status = 'pending') desc, m.requested_at desc limit 200;
end $$;

-- ---------- Obreros app: what the obrero sees about himself ----------
create or replace function public.obrero_me() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_me uuid := private.my_person();
begin
  if v_me is null or not private.is_obrero() then return null; end if;
  return public.obrero_file(v_me) || jsonb_build_object(
    'church', (select jsonb_build_object('id', c.id, 'name', c.name) from public.people p join public.organizations c on c.id = p.church_id where p.id = v_me),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('title', n.title, 'body', n.body, 'at', n.created_at, 'link', n.link, 'read', n.read_at is not null) order by n.created_at desc) from (select * from public.person_notices where person_id = v_me order by created_at desc limit 20) n), '[]'));
end $$;

-- app_context also says whether the person is an obrero

-- obreros may read the church structure (to choose a church for a visit or a move)
create or replace function public.churches_list() returns table (id uuid, name text, zone text, country text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.name, (select z.name from public.organizations z where z.id = private.org_up(c.id, 'zone')), (select n.name from public.organizations n where n.id = private.org_up(c.id, 'national'))
  from public.organizations c where c.kind = 'church' and c.active and (private.is_obrero() or private.has_any_position()) order by 3, 2
$$;

do $$
declare f text;
begin
  foreach f in array array['public.obrero_save(uuid,public.obrero_rank,date,text)','public.obreros_list(uuid)','public.obreros_directory(uuid)','public.obrero_file(uuid)',
    'public.document_set_type(uuid,text)','public.documents_pending(uuid)','public.document_review(uuid,boolean,text)','public.promotion_request(uuid,text)','public.promotions_list(uuid)',
    'public.promotion_get(uuid)','public.promotion_step(uuid,text,date,text,jsonb)','public.promotion_sign(uuid,jsonb)','public.certificate_attach(text,uuid)',
    'public.suspension_propose(uuid,text,date,text,text,jsonb)','public.suspension_decide(uuid,boolean,text,jsonb)','public.suspension_end(uuid,text)','public.suspensions_list(uuid)','public.suspension_letters()',
    'public.salida_create(text,date,date,text,uuid,text)','public.salida_cancel(uuid)','public.salida_decide(uuid,boolean,text,jsonb)','public.salidas_list(uuid)',
    'public.move_request(uuid,uuid,text)','public.move_decide(uuid,boolean,text,jsonb)','public.moves_list(uuid)','public.obrero_me()','public.churches_list()'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  -- the QR pages work without signing in
  revoke execute on function public.certificate_verify(text), public.feedback_form(text), public.feedback_submit(text,jsonb,text) from public;
  grant execute on function public.certificate_verify(text), public.feedback_form(text), public.feedback_submit(text,jsonb,text) to anon, authenticated;
  revoke execute on function private.sign(text,uuid,text,text,jsonb), private.notify_org(uuid,text,text,text), private.notify_person(uuid,text,text,text) from authenticated;
end $$;

-- an obrero reads what his church's zone, country and the international office publish
create or replace function private.obrero_sees(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_obrero() and p_org in (select private.ancestors(pe.church_id) from public.people pe where pe.id = private.my_person())
$$;

-- ---------- files: certificates (PDF made on the device, saved to the person's folder) ----------
create or replace function private.file_allowed(p_purpose text, p_person uuid, p_org uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case p_purpose
    when 'photo' then exists (select 1 from public.people pe where pe.id = p_person and private.can_manage(pe.church_id))
    when 'person_document' then exists (select 1 from public.people pe where pe.id = p_person
                                  and (private.can_manage(pe.church_id) or pe.id = private.my_person()))
    when 'org_document' then private.can_manage(p_org)
    when 'library' then case when p_write then private.can_publish(p_org) else (private.has_any_position() and private.sees_org(p_org)) or private.obrero_sees(p_org) end
    when 'circular' then case when p_write then private.can_publish(p_org) else private.has_any_position() and private.sees_org(p_org) end
    when 'certificate' then exists (select 1 from public.people pe where pe.id = p_person
                                  and (case when p_write then private.can_manage(pe.church_id) or private.zone_admin_for(pe.church_id)
                                            else private.can_read_org(pe.church_id) or pe.id = private.my_person() end))
    else false end
$$;

create or replace function public.file_begin(p_purpose text, p_person uuid, p_org uuid, p_name text, p_mime text, p_size bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid := p_org; v_id uuid; v_path text[]; v_who text;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  if p_purpose in ('photo','person_document','certificate') then
    select church_id, last_name || ', ' || first_name || ' · ' || left(id::text, 8) into v_org, v_who from public.people where id = p_person;
    if v_org is null then raise exception 'Not found'; end if;
  end if;
  if not private.file_allowed(p_purpose, p_person, v_org, true) then raise exception 'Not allowed'; end if;
  if p_purpose = 'photo' and p_mime not in ('image/jpeg','image/png','image/webp') then raise exception 'Photos must be JPG, PNG or WebP'; end if;
  if p_purpose = 'photo' and p_size > 5242880 then raise exception 'The photo is larger than 5 MB'; end if;
  if p_purpose = 'certificate' and p_mime <> 'application/pdf' then raise exception 'Certificates must be PDF'; end if;
  if p_size > 26214400 then raise exception 'The file is larger than 25 MB'; end if;
  insert into public.files(created_by, purpose, person_id, organization_id, name, mime, size_bytes)
  values (auth.uid(), p_purpose, case when p_purpose in ('photo','person_document','certificate') then p_person end, v_org, left(p_name, 200), p_mime, p_size)
  returning id into v_id;
  v_path := private.org_path(v_org);
  v_path := v_path || case p_purpose when 'photo' then array['Personas', v_who, 'Fotos']
                                     when 'person_document' then array['Personas', v_who, 'Documentos']
                                     when 'certificate' then array['Personas', v_who, 'Certificados']
                                     when 'library' then array['Biblioteca']
                                     when 'circular' then array['Circulares']
                                     else array['Documentos'] end;
  return jsonb_build_object('file_id', v_id, 'folders', to_jsonb(v_path));
end $$;

-- ---------- Obreros app ----------
create or replace function public.obrero_library(p_category text default null, p_q text default null)
returns table(id uuid, org_name text, org_kind text, category text, title text, description text, number text, status text,
              has_file boolean, file_name text, file_id uuid, link text, published_on date)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.id, o.name, o.kind::text, d.category, d.title, d.description, d.number, d.status, d.file_id is not null, f.name, d.file_id, d.link, d.published_on
  from public.library_docs d join public.organizations o on o.id = d.organization_id
  left join public.files f on f.id = d.file_id and f.status = 'active'
  where d.removed_at is null and private.obrero_sees(d.organization_id)
    and (p_category is null or d.category = p_category)
    and (coalesce(btrim(p_q), '') = '' or (d.title || ' ' || coalesce(d.number, '') || ' ' || coalesce(d.description, '')) ilike '%' || btrim(p_q) || '%')
  order by d.published_on desc, d.number desc nulls last, d.title
  limit 300
$$;

-- everything the Obreros app shows on Inicio in one call
create or replace function public.obrero_home() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
        'service_type', a.service_type, 'status', a.status, 'note', a.note) order by a.service_date, a.service_time)
      from public.preaching_assignments a join public.organizations c on c.id = a.church_id
      where a.preacher_person = v_me and a.service_date >= current_date and a.status in ('pendiente','confirmado')), '[]'),
    'unavailable', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'from_date', u.from_date, 'to_date', u.to_date, 'note', u.note) order by u.from_date)
      from public.preacher_unavailable u where u.person_id = v_me and u.to_date >= current_date), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'at', n.created_at, 'read', n.read_at is not null) order by n.created_at desc)
      from (select * from public.person_notices where person_id = v_me order by created_at desc limit 20) n), '[]'),
    'pending_requests', (select count(*) from public.salidas where person_id = v_me and status = 'pending') + (select count(*) from public.moves where person_id = v_me and status = 'pending'));
end $$;

-- app_context: also says whether the person is an obrero
create or replace function public.app_context() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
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
    'manages_access', private.is_master() or exists (select 1 from public.positions p where p.person_id = private.my_person() and p.end_date is null
                    and p.title in ('encargado','suplente','secretario') and exists (select 1 from public.organizations o where o.id = p.organization_id and o.kind in ('international','national','zone','church'))),
    'admin_orgs', coalesce((select jsonb_agg(a) from private.admin_orgs() a), '[]'::jsonb),
    'read_orgs', coalesce((select jsonb_agg(r) from (select distinct r from private.read_orgs() r) x), '[]'::jsonb),
    'society_orgs', coalesce((select jsonb_agg(s) from private.society_orgs() s), '[]'::jsonb),
    'my_preaching', (select count(*) from public.preaching_assignments a where a.preacher_person = private.my_person() and a.service_date >= current_date and a.status in ('pendiente','confirmado')),
    'notices_unread', (select count(*) from public.person_notices n where n.person_id = private.my_person() and n.read_at is null))
$$;

revoke execute on function public.obrero_library(text,text), public.obrero_home() from public, anon;
grant execute on function public.obrero_library(text,text), public.obrero_home() to authenticated;
grant execute on function private.obrero_sees(uuid) to authenticated;
