-- Release 4 (correspondence), the parts that do not need signatures:
--   1. Biblioteca: council agreements (numbered, vigente or derogado), doctrinal documents, Sabbath school lessons,
--      regulations. Published by a zone, a country or the international office; read by everyone below it.
--   2. Circulares: sent from a zone, a country or the international office to all churches below it or to
--      chosen ones; each church acknowledges it, and the sender sees who has and who has not.
--   3. Pedido de Literatura: a church orders from the catalogue of its zone or country; the supplier marks it
--      prepared and sent, the church marks it received.
-- Official letters with signatures come with the Obreros database (signatures).
-- Every write goes through the functions below; tables have no direct access.

-- ---------- helpers ----------
-- Organizations where the signed-in person holds something: positions, Secretaría access, or what they read.
create or replace function private.my_orgs() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.organization_id from public.positions p where private.church_domain() and p.person_id = private.my_person() and p.end_date is null
  union
  select a.organization_id from public.app_access a where private.church_domain() and a.person_id = private.my_person() and a.ended_at is null and a.app = 'secretaria'
  union
  select r from private.read_orgs() r
$$;

-- True when the organization is one of mine or above one of mine (what an organization publishes reaches everyone below it).
create or replace function private.sees_org(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (select 1 from private.my_orgs() m where p_org in (select private.ancestors(m)))
$$;

-- Organizations that may publish documents and send circulars: zone, country, international.
create or replace function private.can_publish(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.can_manage(p_org) and exists (select 1 from public.organizations where id = p_org and kind in ('zone','national','international'))
$$;

create or replace function private.org_prefix(p_org uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case kind when 'international' then 'CI' when 'national' then 'CN' when 'zone' then 'CZ' else 'IG' end from public.organizations where id = p_org
$$;

-- ---------- 1. Biblioteca ----------
create table if not exists public.library_docs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  category text not null check (category in ('acuerdo','doctrinal','leccion','reglamento','otro')),
  title text not null check (length(btrim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 2000),
  number text check (number is null or length(number) <= 40),
  session text check (session is null or length(session) <= 120),
  status text not null default 'vigente' check (status in ('vigente','derogado')),
  status_note text check (status_note is null or length(status_note) <= 500),
  period text check (period is null or length(period) <= 40),
  lang text not null default 'es' check (lang in ('es','en','ambos')),
  file_id uuid references public.files(id),
  link text check (link is null or link ~* '^https://'),
  published_on date not null default current_date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_reason text
);
create unique index if not exists library_docs_number on public.library_docs(organization_id, number) where number is not null and removed_at is null;
create index if not exists library_docs_org on public.library_docs(organization_id) where removed_at is null;
alter table public.library_docs enable row level security;

create or replace function public.library_next_number(p_org uuid, p_category text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_prefix text := private.org_prefix(p_org) || case p_category when 'acuerdo' then '' when 'reglamento' then '-R' else '-D' end
                          || '-' || extract(year from current_date)::int || '-'; v_n int;
begin
  if not private.can_publish(p_org) then raise exception 'Not allowed'; end if;
  select coalesce(max(nullif(regexp_replace(substr(number, length(v_prefix) + 1), '\D', '', 'g'), '')::int), 0) + 1 into v_n
  from public.library_docs where organization_id = p_org and number like v_prefix || '%';
  return v_prefix || lpad(v_n::text, 3, '0');
end $$;

create or replace function public.library_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'organization_id', '')::uuid; v_old public.library_docs;
        v_cat text := p ->> 'category'; v_num text := nullif(btrim(p ->> 'number'), ''); v_file uuid := nullif(p ->> 'file_id', '')::uuid;
        v_link text := nullif(btrim(p ->> 'link'), ''); v_status text := coalesce(nullif(p ->> 'status', ''), 'vigente');
begin
  if v_id is not null then
    select * into v_old from public.library_docs where id = v_id and removed_at is null;
    if not found then raise exception 'Not found'; end if;
    v_org := v_old.organization_id;
  end if;
  if v_org is null or not private.can_publish(v_org) then raise exception 'Not allowed'; end if;
  if v_cat is null or v_cat not in ('acuerdo','doctrinal','leccion','reglamento','otro') then raise exception 'Choose the kind of document'; end if;
  if coalesce(btrim(p ->> 'title'), '') = '' then raise exception 'Enter the title'; end if;
  if v_link is not null and v_link !~* '^https://' then raise exception 'The link must start with https://'; end if;
  if v_file is not null and not exists (select 1 from public.files where id = v_file and organization_id = v_org and purpose = 'library' and status = 'active') then
    raise exception 'The file was not found'; end if;
  if v_status = 'derogado' and coalesce(btrim(p ->> 'status_note'), '') = '' then raise exception 'Say why it was repealed'; end if;
  if v_cat in ('acuerdo','reglamento') and v_num is null then v_num := public.library_next_number(v_org, v_cat); end if;
  if v_num is not null and exists (select 1 from public.library_docs where organization_id = v_org and number = v_num and removed_at is null and id is distinct from v_id) then
    raise exception 'That number is already used'; end if;
  if v_id is null then
    insert into public.library_docs(organization_id, category, title, description, number, session, status, status_note, period, lang, file_id, link, published_on)
    values (v_org, v_cat, btrim(p ->> 'title'), nullif(btrim(p ->> 'description'), ''), v_num, nullif(btrim(p ->> 'session'), ''), v_status,
            nullif(btrim(p ->> 'status_note'), ''), nullif(btrim(p ->> 'period'), ''), coalesce(nullif(p ->> 'lang', ''), 'es'), v_file, v_link,
            coalesce(nullif(p ->> 'published_on', '')::date, current_date))
    returning id into v_id;
    perform private.audit('library_add', 'library', v_id, jsonb_build_object('organization_id', v_org, 'title', p ->> 'title', 'number', v_num));
  else
    update public.library_docs set category = v_cat, title = btrim(p ->> 'title'), description = nullif(btrim(p ->> 'description'), ''), number = v_num,
      session = nullif(btrim(p ->> 'session'), ''), status = v_status, status_note = nullif(btrim(p ->> 'status_note'), ''), period = nullif(btrim(p ->> 'period'), ''),
      lang = coalesce(nullif(p ->> 'lang', ''), 'es'), file_id = coalesce(v_file, file_id), link = v_link,
      published_on = coalesce(nullif(p ->> 'published_on', '')::date, published_on), updated_at = now()
    where id = v_id;
    perform private.audit(case when v_old.status = 'vigente' and v_status = 'derogado' then 'library_repeal' else 'library_update' end, 'library', v_id,
      jsonb_build_object('organization_id', v_org, 'title', p ->> 'title', 'number', v_num, 'reason', p ->> 'status_note'));
  end if;
  return v_id;
end $$;

create or replace function public.library_remove(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.library_docs;
begin
  select * into v from public.library_docs where id = p_id and removed_at is null;
  if not found or not private.can_publish(v.organization_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.library_docs set removed_at = now(), removed_reason = btrim(p_reason) where id = p_id;
  perform private.audit('library_remove', 'library', p_id, jsonb_build_object('organization_id', v.organization_id, 'title', v.title, 'reason', p_reason));
end $$;

-- Everything the signed-in person can read: published by their organizations or any above them.
create or replace function public.library_list(p_category text default null, p_q text default null)
returns table(id uuid, organization_id uuid, org_name text, org_kind text, category text, title text, description text, number text, session text,
              status text, status_note text, period text, lang text, has_file boolean, file_name text, file_id uuid, link text, published_on date, can_edit boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.id, d.organization_id, o.name, o.kind::text, d.category, d.title, d.description, d.number, d.session, d.status, d.status_note, d.period, d.lang,
         d.file_id is not null, f.name, d.file_id, d.link, d.published_on, private.can_publish(d.organization_id)
  from public.library_docs d join public.organizations o on o.id = d.organization_id
  left join public.files f on f.id = d.file_id and f.status = 'active'
  where d.removed_at is null and private.has_any_position() and private.sees_org(d.organization_id)
    and (p_category is null or d.category = p_category)
    and (coalesce(btrim(p_q), '') = '' or (d.title || ' ' || coalesce(d.number, '') || ' ' || coalesce(d.description, '') || ' ' || coalesce(d.session, '')) ilike '%' || btrim(p_q) || '%')
  order by d.published_on desc, d.number desc nulls last, d.title
  limit 500
$$;

-- ---------- 2. Circulares ----------
create table if not exists public.circulars (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  number text not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null check (length(btrim(body)) between 1 and 20000),
  file_id uuid references public.files(id),
  link text check (link is null or link ~* '^https://'),
  audience text not null default 'all' check (audience in ('all','chosen')),
  ack_by date,
  sent_at timestamptz not null default now(),
  sent_by uuid default auth.uid(),
  sent_person uuid,
  withdrawn_at timestamptz,
  withdrawn_reason text
);
create unique index if not exists circulars_number on public.circulars(organization_id, number);
create table if not exists public.circular_targets (
  circular_id uuid not null references public.circulars(id) on delete cascade,
  church_id uuid not null references public.organizations(id),
  read_at timestamptz,
  ack_at timestamptz,
  ack_by uuid,
  ack_person uuid,
  ack_note text check (ack_note is null or length(ack_note) <= 1000),
  primary key (circular_id, church_id)
);
create index if not exists circular_targets_church on public.circular_targets(church_id);
alter table public.circulars enable row level security;
alter table public.circular_targets enable row level security;

-- A church's people see a circular when it is addressed to their church (positions in the church or its societies,
-- Secretaría access, or a level above that reads it).
create or replace function private.sees_church(p_church uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or exists (select 1 from private.read_orgs() r where r = p_church)
    or exists (select 1 from private.my_orgs() m where p_church in (select private.ancestors(m)))
$$;

create or replace function public.circular_send(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid := (p ->> 'organization_id')::uuid; v_id uuid; v_num text; v_n int; v_prefix text; v_file uuid := nullif(p ->> 'file_id', '')::uuid;
        v_link text := nullif(btrim(p ->> 'link'), ''); v_aud text := coalesce(nullif(p ->> 'audience', ''), 'all'); v_count int;
begin
  if v_org is null or not private.can_publish(v_org) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'title'), '') = '' or coalesce(btrim(p ->> 'body'), '') = '' then raise exception 'Enter the title and the text'; end if;
  if v_link is not null and v_link !~* '^https://' then raise exception 'The link must start with https://'; end if;
  if v_file is not null and not exists (select 1 from public.files where id = v_file and organization_id = v_org and purpose = 'circular' and status = 'active') then
    raise exception 'The file was not found'; end if;
  if nullif(p ->> 'ack_by', '')::date < current_date then raise exception 'The answer date is in the past'; end if;
  v_prefix := 'CIR-' || private.org_prefix(v_org) || '-' || extract(year from current_date)::int || '-';
  select coalesce(max(nullif(regexp_replace(substr(number, length(v_prefix) + 1), '\D', '', 'g'), '')::int), 0) + 1 into v_n
  from public.circulars where organization_id = v_org and number like v_prefix || '%';
  v_num := v_prefix || lpad(v_n::text, 3, '0');
  insert into public.circulars(organization_id, number, title, body, file_id, link, audience, ack_by, sent_person)
  values (v_org, v_num, btrim(p ->> 'title'), btrim(p ->> 'body'), v_file, v_link, v_aud, nullif(p ->> 'ack_by', '')::date, private.my_person())
  returning id into v_id;
  insert into public.circular_targets(circular_id, church_id)
  select v_id, o.id from public.organizations o
  where o.kind = 'church' and o.active and o.id in (select private.descendants(v_org))
    and (v_aud = 'all' or o.id in (select (jsonb_array_elements_text(coalesce(p -> 'churches', '[]'::jsonb)))::uuid));
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'Choose at least one church'; end if;
  insert into public.notifications(organization_id, title, body)
  select t.church_id, 'Circular ' || v_num || ': ' || btrim(p ->> 'title'), left(btrim(p ->> 'body'), 280) from public.circular_targets t where t.circular_id = v_id;
  perform private.audit('circular_send', 'circular', v_id, jsonb_build_object('organization_id', v_org, 'number', v_num, 'title', p ->> 'title', 'churches', v_count));
  return v_id;
end $$;

create or replace function public.circular_withdraw(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.circulars;
begin
  select * into c from public.circulars where id = p_id and withdrawn_at is null;
  if not found or not private.can_publish(c.organization_id) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.circulars set withdrawn_at = now(), withdrawn_reason = btrim(p_reason) where id = p_id;
  perform private.audit('circular_withdraw', 'circular', p_id, jsonb_build_object('organization_id', c.organization_id, 'number', c.number, 'reason', p_reason));
end $$;

-- Sent by an organization I publish for (or read): with how many churches have acknowledged.
create or replace function public.circulars_sent(p_org uuid)
returns table(id uuid, organization_id uuid, org_name text, number text, title text, body text, has_file boolean, file_id uuid, file_name text, link text, audience text,
              ack_by date, sent_at timestamptz, sent_by_name text, withdrawn_at timestamptz, withdrawn_reason text, churches int, acknowledged int, can_edit boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.organization_id, o.name, c.number, c.title, c.body, c.file_id is not null, c.file_id, f.name, c.link, c.audience, c.ack_by, c.sent_at,
         private.pname(c.sent_person), c.withdrawn_at, c.withdrawn_reason,
         (select count(*) from public.circular_targets t where t.circular_id = c.id)::int,
         (select count(*) from public.circular_targets t where t.circular_id = c.id and t.ack_at is not null)::int,
         private.can_publish(c.organization_id)
  from public.circulars c join public.organizations o on o.id = c.organization_id
  left join public.files f on f.id = c.file_id and f.status = 'active'
  where c.organization_id in (select private.descendants(p_org))
    and (private.is_master() or exists (select 1 from private.read_orgs() r where r = c.organization_id))
  order by c.sent_at desc limit 300
$$;

create or replace function public.circular_targets_list(p_id uuid)
returns table(church_id uuid, church text, zone text, read_at timestamptz, ack_at timestamptz, ack_name text, ack_note text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.circulars where id = p_id;
  if v_org is null or not (private.is_master() or exists (select 1 from private.read_orgs() r where r = v_org)) then raise exception 'Not found'; end if;
  return query select t.church_id, o.name, z.name, t.read_at, t.ack_at, private.pname(t.ack_person), t.ack_note
    from public.circular_targets t join public.organizations o on o.id = t.church_id left join public.organizations z on z.id = o.parent_id
    where t.circular_id = p_id order by (t.ack_at is not null), z.name, o.name;
end $$;

-- Received by a church: newest first, with its acknowledgement.
create or replace function public.circulars_inbox(p_church uuid)
returns table(id uuid, organization_id uuid, org_name text, number text, title text, body text, has_file boolean, file_id uuid, file_name text, link text,
              ack_by date, sent_at timestamptz, sent_by_name text, withdrawn_at timestamptz, withdrawn_reason text, read_at timestamptz, ack_at timestamptz,
              ack_name text, ack_note text, can_ack boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.organization_id, o.name, c.number, c.title, c.body, c.file_id is not null, c.file_id, f.name, c.link, c.ack_by, c.sent_at, private.pname(c.sent_person),
         c.withdrawn_at, c.withdrawn_reason, t.read_at, t.ack_at, private.pname(t.ack_person), t.ack_note, private.can_manage(t.church_id)
  from public.circular_targets t join public.circulars c on c.id = t.circular_id join public.organizations o on o.id = c.organization_id
  left join public.files f on f.id = c.file_id and f.status = 'active'
  where t.church_id = p_church and private.has_any_position() and private.sees_church(p_church)
  order by c.sent_at desc limit 300
$$;

create or replace function public.circular_mark_read(p_id uuid, p_church uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.circular_targets set read_at = now() where circular_id = p_id and church_id = p_church and read_at is null and private.can_manage(p_church)
$$;

create or replace function public.circular_ack(p_id uuid, p_church uuid, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.circulars;
begin
  if not private.can_manage(p_church) then raise exception 'Not allowed'; end if;
  select * into c from public.circulars where id = p_id;
  if not found or not exists (select 1 from public.circular_targets where circular_id = p_id and church_id = p_church) then raise exception 'Not found'; end if;
  if c.withdrawn_at is not null then raise exception 'This circular was withdrawn'; end if;
  update public.circular_targets set ack_at = now(), ack_by = auth.uid(), ack_person = private.my_person(), ack_note = nullif(btrim(p_note), ''), read_at = coalesce(read_at, now())
  where circular_id = p_id and church_id = p_church and ack_at is null;
  if not found then raise exception 'Already acknowledged'; end if;
  perform private.audit('circular_ack', 'circular', p_id, jsonb_build_object('organization_id', p_church, 'number', c.number, 'title', c.title));
end $$;

-- ---------- 3. Pedido de Literatura ----------
create table if not exists public.literature_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (length(btrim(name)) between 1 and 160),
  code text check (code is null or length(code) <= 40),
  price numeric(10,2) check (price is null or price between 0 and 100000),
  lang text not null default 'es' check (lang in ('es','en','ambos')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.literature_orders (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  supplier_id uuid not null references public.organizations(id),
  number text not null,
  status text not null default 'enviado' check (status in ('enviado','preparando','despachado','recibido','cancelado')),
  notes text check (notes is null or length(notes) <= 2000),
  supplier_note text check (supplier_note is null or length(supplier_note) <= 2000),
  created_by uuid default auth.uid(),
  created_person uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists literature_orders_number on public.literature_orders(supplier_id, number);
create table if not exists public.literature_order_lines (
  order_id uuid not null references public.literature_orders(id) on delete cascade,
  line int not null,
  item_id uuid references public.literature_items(id),
  item_name text not null,
  unit_price numeric(10,2),
  quantity int not null check (quantity between 1 and 10000),
  primary key (order_id, line)
);
alter table public.literature_items enable row level security;
alter table public.literature_orders enable row level security;
alter table public.literature_order_lines enable row level security;

create or replace function public.literature_item_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'organization_id', '')::uuid;
begin
  if v_id is not null then select organization_id into v_org from public.literature_items where id = v_id; end if;
  if v_org is null or not private.can_publish(v_org) then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Enter the name'; end if;
  if v_id is null then
    insert into public.literature_items(organization_id, name, code, price, lang, active)
    values (v_org, btrim(p ->> 'name'), nullif(btrim(p ->> 'code'), ''), nullif(p ->> 'price', '')::numeric, coalesce(nullif(p ->> 'lang', ''), 'es'), coalesce((p ->> 'active')::boolean, true))
    returning id into v_id;
  else
    update public.literature_items set name = btrim(p ->> 'name'), code = nullif(btrim(p ->> 'code'), ''), price = nullif(p ->> 'price', '')::numeric,
      lang = coalesce(nullif(p ->> 'lang', ''), 'es'), active = coalesce((p ->> 'active')::boolean, true) where id = v_id;
  end if;
  perform private.audit('literature_item', 'literature', v_id, jsonb_build_object('organization_id', v_org, 'name', p ->> 'name'));
  return v_id;
end $$;

-- Catalogues a church can order from (its zone, country, international) or that an organization keeps.
create or replace function public.literature_items_list(p_org uuid)
returns table(id uuid, organization_id uuid, org_name text, name text, code text, price numeric, lang text, active boolean, can_edit boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.id, i.organization_id, o.name, i.name, i.code, i.price, i.lang, i.active, private.can_publish(i.organization_id)
  from public.literature_items i join public.organizations o on o.id = i.organization_id
  where private.has_any_position() and private.sees_org(i.organization_id)
    and (i.organization_id in (select private.ancestors(p_org)) or i.organization_id = p_org)
    and (i.active or private.can_publish(i.organization_id))
  order by o.name, i.name
$$;

create or replace function public.literature_order_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid := (p ->> 'church_id')::uuid; v_sup uuid := (p ->> 'supplier_id')::uuid; v_id uuid; v_n int; v_prefix text; l jsonb; i int := 0; it public.literature_items;
begin
  if v_church is null or not private.can_manage(v_church) or not exists (select 1 from public.organizations where id = v_church and kind = 'church') then raise exception 'Not allowed'; end if;
  if v_sup is null or v_sup = v_church or v_sup not in (select private.ancestors(v_church)) then raise exception 'Choose who you order from'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]'::jsonb)) = 0 then raise exception 'Add at least one item'; end if;
  v_prefix := 'LIT-' || extract(year from current_date)::int || '-';
  select coalesce(max(nullif(regexp_replace(substr(number, length(v_prefix) + 1), '\D', '', 'g'), '')::int), 0) + 1 into v_n
  from public.literature_orders where supplier_id = v_sup and number like v_prefix || '%';
  insert into public.literature_orders(church_id, supplier_id, number, notes, created_person)
  values (v_church, v_sup, v_prefix || lpad(v_n::text, 4, '0'), nullif(btrim(p ->> 'notes'), ''), private.my_person()) returning id into v_id;
  for l in select * from jsonb_array_elements(p -> 'lines') loop
    if coalesce((l ->> 'quantity')::int, 0) < 1 then continue; end if;
    i := i + 1;
    if nullif(l ->> 'item_id', '') is not null then
      select * into it from public.literature_items where id = (l ->> 'item_id')::uuid and organization_id = v_sup and active;
      if not found then raise exception 'An item is no longer offered'; end if;
      insert into public.literature_order_lines values (v_id, i, it.id, it.name, it.price, (l ->> 'quantity')::int);
    else
      if coalesce(btrim(l ->> 'name'), '') = '' then raise exception 'Enter the name of each item'; end if;
      insert into public.literature_order_lines values (v_id, i, null, left(btrim(l ->> 'name'), 160), null, (l ->> 'quantity')::int);
    end if;
  end loop;
  if i = 0 then raise exception 'Add at least one item'; end if;
  insert into public.notifications(organization_id, title, body)
  values (v_sup, 'Pedido de literatura ' || v_prefix || lpad(v_n::text, 4, '0'), (select name from public.organizations where id = v_church) || ' · ' || i || ' artículo(s)');
  perform private.audit('literature_order', 'literature', v_id, jsonb_build_object('organization_id', v_church, 'supplier', v_sup, 'lines', i));
  return v_id;
end $$;

-- The church moves it to received or cancels it while it is not yet sent; the supplier moves it forward.
create or replace function public.literature_order_status(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.literature_orders; v_sup boolean; v_church boolean;
begin
  select * into o from public.literature_orders where id = p_id;
  if not found then raise exception 'Not found'; end if;
  v_sup := private.can_manage(o.supplier_id); v_church := private.can_manage(o.church_id);
  if p_status in ('preparando','despachado') and not v_sup then raise exception 'Not allowed'; end if;
  if p_status = 'recibido' and not v_church then raise exception 'Not allowed'; end if;
  if p_status = 'cancelado' and not (v_sup or (v_church and o.status = 'enviado')) then raise exception 'Not allowed'; end if;
  if p_status not in ('preparando','despachado','recibido','cancelado') then raise exception 'Not allowed'; end if;
  if o.status in ('recibido','cancelado') then raise exception 'This order is closed'; end if;
  if p_status = 'cancelado' and coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
  update public.literature_orders set status = p_status, updated_at = now(),
    supplier_note = case when v_sup and nullif(btrim(p_note), '') is not null then btrim(p_note) else supplier_note end where id = p_id;
  if p_status in ('despachado','cancelado') then
    insert into public.notifications(organization_id, title, body) values (o.church_id, 'Pedido ' || o.number || ': ' || p_status, coalesce(nullif(btrim(p_note), ''), ''));
  end if;
  perform private.audit('literature_status', 'literature', p_id, jsonb_build_object('organization_id', o.church_id, 'status', p_status, 'number', o.number, 'reason', p_note));
end $$;

-- Orders of a church (p_side 'church') or orders received by a zone/country (p_side 'supplier').
create or replace function public.literature_orders_list(p_org uuid, p_side text)
returns table(id uuid, number text, church_id uuid, church text, supplier_id uuid, supplier text, status text, notes text, supplier_note text, created_at timestamptz,
              updated_at timestamptz, created_name text, lines jsonb, total numeric, can_supply boolean, can_receive boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id, o.number, o.church_id, c.name, o.supplier_id, s.name, o.status, o.notes, o.supplier_note, o.created_at, o.updated_at, private.pname(o.created_person),
         (select jsonb_agg(jsonb_build_object('name', l.item_name, 'quantity', l.quantity, 'price', l.unit_price) order by l.line) from public.literature_order_lines l where l.order_id = o.id),
         (select sum(l.quantity * l.unit_price) from public.literature_order_lines l where l.order_id = o.id),
         private.can_manage(o.supplier_id), private.can_manage(o.church_id)
  from public.literature_orders o join public.organizations c on c.id = o.church_id join public.organizations s on s.id = o.supplier_id
  where (case when p_side = 'supplier' then o.supplier_id = p_org else o.church_id in (select private.descendants(p_org)) end)
    and (private.is_master() or exists (select 1 from private.read_orgs() r where r = (case when p_side = 'supplier' then o.supplier_id else o.church_id end)))
  order by o.created_at desc limit 300
$$;

-- ---------- Drive files: library and circular attachments ----------
-- 'certificate' is allowed here too so the Obreros database can add it to file_allowed without touching this check again.
alter table public.files drop constraint if exists files_purpose_check;
alter table public.files add constraint files_purpose_check check (purpose in ('photo','person_document','org_document','library','circular','certificate'));
create or replace function private.file_allowed(p_purpose text, p_person uuid, p_org uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case p_purpose
    when 'photo' then exists (select 1 from public.people pe where pe.id = p_person and private.can_manage(pe.church_id))
    when 'person_document' then exists (select 1 from public.people pe where pe.id = p_person
                                  and (private.can_manage(pe.church_id) or pe.id = private.my_person()))
    when 'org_document' then private.can_manage(p_org)
    when 'library' then case when p_write then private.can_publish(p_org) else private.has_any_position() and private.sees_org(p_org) end
    when 'circular' then case when p_write then private.can_publish(p_org) else private.has_any_position() and private.sees_org(p_org) end
    else false end
$$;

create or replace function public.file_begin(p_purpose text, p_person uuid, p_org uuid, p_name text, p_mime text, p_size bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid := p_org; v_id uuid; v_path text[]; v_who text;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  if p_purpose in ('photo','person_document') then
    select church_id, last_name || ', ' || first_name || ' · ' || left(id::text, 8) into v_org, v_who from public.people where id = p_person;
    if v_org is null then raise exception 'Not found'; end if;
  end if;
  if not private.file_allowed(p_purpose, p_person, v_org, true) then raise exception 'Not allowed'; end if;
  if p_purpose = 'photo' and p_mime not in ('image/jpeg','image/png','image/webp') then raise exception 'Photos must be JPG, PNG or WebP'; end if;
  if p_purpose = 'photo' and p_size > 5242880 then raise exception 'The photo is larger than 5 MB'; end if;
  if p_size > 26214400 then raise exception 'The file is larger than 25 MB'; end if;
  insert into public.files(created_by, purpose, person_id, organization_id, name, mime, size_bytes)
  values (auth.uid(), p_purpose, case when p_purpose in ('photo','person_document') then p_person end, v_org, left(p_name, 200), p_mime, p_size)
  returning id into v_id;
  v_path := private.org_path(v_org);
  v_path := v_path || case p_purpose when 'photo' then array['Personas', v_who, 'Fotos']
                                     when 'person_document' then array['Personas', v_who, 'Documentos']
                                     when 'library' then array['Biblioteca']
                                     when 'circular' then array['Circulares']
                                     else array['Documentos'] end;
  return jsonb_build_object('file_id', v_id, 'folders', to_jsonb(v_path));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.library_next_number(uuid,text)','public.library_save(jsonb)','public.library_remove(uuid,text)','public.library_list(text,text)',
    'public.circular_send(jsonb)','public.circular_withdraw(uuid,text)','public.circulars_sent(uuid)','public.circular_targets_list(uuid)','public.circulars_inbox(uuid)',
    'public.circular_mark_read(uuid,uuid)','public.circular_ack(uuid,uuid,text)','public.literature_item_save(jsonb)','public.literature_items_list(uuid)',
    'public.literature_order_save(jsonb)','public.literature_order_status(uuid,text,text)','public.literature_orders_list(uuid,text)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  foreach f in array array['private.my_orgs()','private.sees_org(uuid)','private.can_publish(uuid)','private.org_prefix(uuid)','private.sees_church(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
