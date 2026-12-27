-- Correspondencia › Cartas oficiales (owner, 26 Dec 2026). A letter is signed by who sends it and goes up step by step:
--   church → itself: no approval · church → zone: the zone signs · church → nation: the zone, then the nation
--   zone → itself: no approval · zone → nation: the nation signs · nation → itself: its own signatures
--   nation → international: its own signatures, then one signature from every other country
-- National signatures: Secretario and Encargado Nacional (one is enough in a country without zone officers, or when the
-- same person holds both). A country without zone officers has no zone step.
create table if not exists public.official_letters (
  id uuid primary key default gen_random_uuid(),
  origin_org uuid not null references public.organizations(id),
  reach text not null check (reach in ('church','zone','national','international')),
  reach_org uuid not null references public.organizations(id),
  audience text not null default 'office' check (audience in ('office','churches')),
  addressee text check (addressee is null or length(addressee) <= 200),
  title text not null check (length(title) between 1 and 200),
  body text not null check (length(body) between 1 and 20000),
  link text check (link is null or link ~* '^https://'),
  status text not null default 'review' check (status in ('review','approved','returned','cancelled')),
  round int not null default 1,
  number text,
  created_person uuid references public.people(id), created_user uuid references auth.users(id), created_name text,
  created_at timestamptz not null default now(), sent_at timestamptz not null default now(), approved_at timestamptz,
  decision_note text, decided_name text, decided_at timestamptz
);
create index if not exists official_letters_origin on public.official_letters(origin_org, sent_at desc);
create index if not exists official_letters_reach on public.official_letters(reach_org, status);
create index if not exists official_letters_person on public.official_letters(created_person);
create index if not exists official_letters_user on public.official_letters(created_user);
alter table public.official_letters enable row level security;
-- reads and writes only through the functions below

-- every signature a letter needs, in order (k = turn; the ones that share a turn may sign in any order)
create or replace function private.letter_steps(p_id uuid) returns table (k int, step text, org uuid, titles text[], label text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare l public.official_letters; v_kind text; v_nat uuid; v_n public.organizations; c public.organizations;
begin
  select * into l from public.official_letters where id = p_id;
  select kind::text into v_kind from public.organizations where id = l.origin_org;
  v_nat := private.org_up(l.origin_org, 'national');
  select * into v_n from public.organizations where id = v_nat;
  if v_kind in ('church','zone','international') then
    k := 0; step := 'origin'; org := l.origin_org; titles := array['encargado','suplente','secretario']; label := 'origin'; return next;
  end if;
  if v_kind = 'church' and l.reach in ('zone','national') and v_n.zone_officers then
    k := 1; step := 'zone'; org := private.org_up(l.origin_org, 'zone'); titles := array['encargado','suplente','secretario']; label := 'zone'; return next;
  end if;
  if v_kind <> 'international' and (v_kind = 'national' or l.reach = 'national' or (l.reach = 'zone' and v_kind = 'church' and not v_n.zone_officers)) then
    k := 2; org := v_nat;
    if not v_n.zone_officers or exists (select 1 from public.positions a join public.positions b on b.person_id = a.person_id and b.organization_id = a.organization_id
        where a.organization_id = v_nat and a.title = 'secretario' and b.title = 'encargado' and a.end_date is null and b.end_date is null) then
      step := 'national'; titles := array['encargado','suplente','secretario']; label := 'national'; return next;
    else
      step := 'national_secretario'; titles := array['secretario']; label := 'national_secretario'; return next;
      step := 'national_encargado'; titles := array['encargado','suplente']; label := 'national_encargado'; return next;
    end if;
  end if;
  if l.reach = 'international' then
    for c in select * from public.organizations o where o.kind = 'national' and o.active and o.id is distinct from v_nat order by o.name loop
      k := 3; step := 'country:' || c.id; org := c.id; titles := array['encargado','suplente','secretario']; label := 'country'; return next;
    end loop;
  end if;
end $$;

create or replace function private.letter_missing(p_id uuid) returns table (k int, step text, org uuid, titles text[], label text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.* from private.letter_steps(p_id) s join public.official_letters l on l.id = p_id
  where not exists (select 1 from public.signatures g where g.entity = 'letter' and g.entity_id = p_id and g.step = l.round || ':' || s.step)
$$;

-- the signature this person can give now (only the first turn that is still missing); one person, one signature per turn
create or replace function private.letter_my_step(p_id uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select m.step from private.letter_missing(p_id) m join public.official_letters l on l.id = p_id
  where l.status = 'review' and m.k = (select min(k) from private.letter_missing(p_id)) and private.holds(m.org, m.titles)
    and (private.is_master() or m.k <> 2 or not exists (select 1 from public.signatures g where g.entity = 'letter' and g.entity_id = p_id and g.signer_user = auth.uid() and g.step like l.round || ':national%'))
  order by m.step desc limit 1
$$;

create or replace function private.letter_sign(p_id uuid, p_step text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.official_letters; s record; v_role text;
begin
  select * into l from public.official_letters where id = p_id;
  select * into s from private.letter_steps(p_id) x where x.step = p_step;
  select case p.title::text when 'secretario' then 'Secretario' when 'suplente' then 'Encargado suplente' else 'Encargado' end into v_role from public.positions p
  where p.person_id = private.my_person() and p.organization_id = s.org and p.end_date is null and p.title::text = any(s.titles)
  order by array_position(array['encargado','secretario','suplente'], p.title::text) limit 1;
  perform private.sign('letter', p_id, l.round || ':' || p_step, coalesce(v_role, 'Administrador') || ' · ' || (select name from public.organizations where id = s.org), p_sig);
end $$;

-- after a signature: tell the next ones, or close the letter with its number and deliver it
create or replace function private.letter_advance(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.official_letters; v_from text; v_prefix text; v_n int; v_num text;
begin
  select * into l from public.official_letters where id = p_id for update;
  select name into v_from from public.organizations where id = l.origin_org;
  if exists (select 1 from private.letter_missing(p_id)) then
    perform private.notify_org(q.org, 'Carta por firmar: ' || l.title, 'De ' || v_from, '#/correspondencia/cartas')
    from (select distinct m.org from private.letter_missing(p_id) m where m.k = (select min(k) from private.letter_missing(p_id))) q;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('letter' || l.origin_org::text));
  v_prefix := 'CAR-' || private.org_prefix(l.origin_org) || '-' || extract(year from current_date)::int || '-';
  select coalesce(max(substr(number, length(v_prefix) + 1)::int), 0) + 1 into v_n from public.official_letters where origin_org = l.origin_org and number like v_prefix || '%';
  v_num := v_prefix || lpad(v_n::text, 3, '0');
  update public.official_letters set status = 'approved', approved_at = now(), number = v_num where id = p_id;
  if l.reach_org <> l.origin_org then
    perform private.notify_org(l.origin_org, 'Carta aprobada: ' || l.title, v_num, '#/correspondencia/cartas');
  end if;
  if l.reach <> 'church' then
    insert into public.notifications(organization_id, title, body, link)
    select o.id, 'Carta oficial: ' || l.title, v_num || ' · ' || v_from, '#/correspondencia/cartas' from public.organizations o
    where o.active and o.id <> l.origin_org and private.letter_received(p_id, o.id) and o.kind in ('church','zone','national');
  end if;
  perform private.audit('letter_approved', 'organization', l.origin_org, jsonb_build_object('letter', p_id, 'number', v_num, 'title', l.title));
end $$;

-- did this place receive the letter? "office": only the administration it was sent to; "churches": also everything under it
create or replace function private.letter_received(p_id uuid, p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.official_letters l join public.organizations o on o.id = p_org
    where l.id = p_id and l.status = 'approved' and l.reach <> 'church'
      and (o.id = l.reach_org or (l.reach = 'international' and o.kind = 'national')
           or (l.audience = 'churches' and o.kind in ('church','zone','national') and l.reach_org in (select private.ancestors(o.id)))))
$$;

create or replace function private.letter_box(p_id uuid, p_org uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when l.origin_org = p_org then 'mine'
    when l.status in ('review','returned') and exists (select 1 from private.letter_steps(l.id) s where s.org = p_org
      and s.k <= coalesce((select min(m.k) from private.letter_missing(l.id) m), 9)) then 'steps'
    when l.status = 'approved' and (private.letter_received(l.id, p_org) or exists (select 1 from private.letter_steps(l.id) s where s.org = p_org)) then 'in' end
  from public.official_letters l where l.id = p_id
$$;

create or replace function public.letters_list(p_org uuid) returns table (id uuid, box text, number text, title text, addressee text, origin text, origin_kind text, reach text, reach_name text,
  audience text, status text, created_name text, sent_at timestamptz, approved_at timestamptz, decision_note text, decided_name text, my_turn boolean, waiting jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query select l.id, b.box, l.number, l.title, l.addressee, o.name, o.kind::text, l.reach, r.name, l.audience, l.status, l.created_name, l.sent_at, l.approved_at, l.decision_note, l.decided_name,
    l.status = 'review' and exists (select 1 from private.letter_missing(l.id) m where m.org = p_org and m.step = private.letter_my_step(l.id)),
    case when l.status = 'review' then coalesce((select jsonb_agg(jsonb_build_object('label', m.label, 'org', mo.name) order by m.step desc) from private.letter_missing(l.id) m join public.organizations mo on mo.id = m.org
      where m.k = (select min(k) from private.letter_missing(l.id))), '[]') else '[]'::jsonb end
  from public.official_letters l cross join lateral (select private.letter_box(l.id, p_org) box) b
    join public.organizations o on o.id = l.origin_org join public.organizations r on r.id = l.reach_org
  where b.box is not null and l.sent_at > now() - interval '3 years'
  order by l.sent_at desc limit 300;
end $$;

create or replace function public.letter_get(p_id uuid, p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare l public.official_letters; v_box text;
begin
  select * into l from public.official_letters where id = p_id;
  if not found or not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  v_box := private.letter_box(p_id, p_org);
  if v_box is null then raise exception 'Not allowed'; end if;
  return jsonb_build_object('id', l.id, 'box', v_box, 'number', l.number, 'title', l.title, 'body', l.body, 'link', l.link, 'addressee', l.addressee, 'reach', l.reach, 'audience', l.audience, 'status', l.status,
    'origin', (select name from public.organizations where id = l.origin_org), 'origin_org', l.origin_org, 'reach_name', (select name from public.organizations where id = l.reach_org), 'created_name', l.created_name,
    'sent_at', l.sent_at, 'approved_at', l.approved_at, 'decision_note', l.decision_note, 'decided_name', l.decided_name,
    'my_turn', l.status = 'review' and exists (select 1 from private.letter_missing(l.id) m where m.org = p_org and m.step = private.letter_my_step(l.id)),
    'can_edit', l.status = 'returned' and private.holds(l.origin_org, array['encargado','suplente','secretario']),
    'can_cancel', l.status in ('review','returned') and private.holds(l.origin_org, array['encargado','suplente','secretario']),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('label', s.label, 'org', so.name, 'turn', s.k, 'name', g.signer_name, 'role', g.role_label, 'at', g.signed_at,
        'picture', case when l.status = 'approved' then g.picture end) order by s.k, s.step desc)
      from private.letter_steps(l.id) s join public.organizations so on so.id = s.org
      left join public.signatures g on g.entity = 'letter' and g.entity_id = l.id and g.step = l.round || ':' || s.step), '[]'));
end $$;

-- write and sign a letter, or correct one that was returned (every signature starts again)
create or replace function public.letter_send(p jsonb, p_sig jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_org uuid := nullif(p ->> 'origin_org', '')::uuid; v_reach text := p ->> 'reach'; v_kind text; v_to uuid; v_step text; v_link text := nullif(btrim(p ->> 'link'), '');
begin
  if v_id is not null then
    select origin_org into v_org from public.official_letters where id = v_id and status = 'returned' for update;
    if not found then raise exception 'That step is not possible now'; end if;
  end if;
  if v_org is null or not private.holds(v_org, array['encargado','suplente','secretario']) then raise exception 'Not allowed'; end if;
  select kind::text into v_kind from public.organizations where id = v_org and active;
  if v_reach is null or not coalesce(case v_kind when 'church' then v_reach in ('church','zone','national') when 'zone' then v_reach in ('zone','national')
      when 'national' then v_reach in ('national','international') when 'international' then v_reach = 'international' end, false)
    or (v_kind = 'church' and v_reach = 'zone' and private.no_zone_officers(v_org)) then raise exception 'Choose who the letter is for'; end if;
  if coalesce(btrim(p ->> 'title'), '') = '' or coalesce(btrim(p ->> 'body'), '') = '' then raise exception 'Enter the title and the text'; end if;
  if v_link is not null and v_link !~* '^https://' then raise exception 'The link must start with https://'; end if;
  v_to := case v_reach when 'church' then v_org when 'international' then (select id from public.organizations where kind = 'international' and active limit 1) else private.org_up(v_org, v_reach::public.org_kind) end;
  if v_to is null then raise exception 'Choose who the letter is for'; end if;
  if v_id is null then
    insert into public.official_letters(origin_org, reach, reach_org, audience, addressee, title, body, link, created_person, created_user, created_name)
    values (v_org, v_reach, v_to, case when v_reach <> 'church' and p ->> 'audience' = 'churches' then 'churches' else 'office' end, nullif(left(btrim(p ->> 'addressee'), 200), ''),
      left(btrim(p ->> 'title'), 200), btrim(p ->> 'body'), v_link, private.my_person(), auth.uid(), private.my_name()) returning id into v_id;
  else
    update public.official_letters set reach = v_reach, reach_org = v_to, audience = case when v_reach <> 'church' and p ->> 'audience' = 'churches' then 'churches' else 'office' end,
      addressee = nullif(left(btrim(p ->> 'addressee'), 200), ''), title = left(btrim(p ->> 'title'), 200), body = btrim(p ->> 'body'), link = v_link, status = 'review', round = round + 1, sent_at = now(),
      decision_note = null, decided_name = null, decided_at = null where id = v_id;
  end if;
  if v_reach = 'international' and not exists (select 1 from private.letter_steps(v_id) s where s.k = 3) then raise exception 'There is no other country to sign yet'; end if;
  v_step := private.letter_my_step(v_id);
  if v_step is null then raise exception 'Not allowed'; end if;
  perform private.letter_sign(v_id, v_step, p_sig);
  perform private.audit('letter_send', 'organization', v_org, jsonb_build_object('letter', v_id, 'title', p ->> 'title', 'reach', v_reach));
  perform private.letter_advance(v_id);
  return v_id;
end $$;

create or replace function public.letter_decide(p_id uuid, p_org uuid, p_ok boolean, p_note text, p_sig jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.official_letters; v_step text;
begin
  select * into l from public.official_letters where id = p_id for update;
  if not found or l.status <> 'review' then raise exception 'That step is not possible now'; end if;
  v_step := private.letter_my_step(p_id);
  if v_step is null or not exists (select 1 from private.letter_missing(p_id) m where m.step = v_step and m.org = p_org) then raise exception 'Not allowed'; end if;
  if p_ok then
    perform private.letter_sign(p_id, v_step, p_sig);
    perform private.audit('letter_sign', 'organization', p_org, jsonb_build_object('letter', p_id, 'title', l.title));
    perform private.letter_advance(p_id);
  else
    if coalesce(btrim(p_note), '') = '' then raise exception 'Enter the reason'; end if;
    update public.official_letters set status = 'returned', decision_note = left(btrim(p_note), 1000), decided_name = private.my_name(), decided_at = now() where id = p_id;
    perform private.notify_org(l.origin_org, 'Carta devuelta: ' || l.title, left(btrim(p_note), 500), '#/correspondencia/cartas');
    perform private.audit('letter_return', 'organization', p_org, jsonb_build_object('letter', p_id, 'title', l.title, 'reason', p_note));
  end if;
end $$;

create or replace function public.letter_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.official_letters;
begin
  select * into l from public.official_letters where id = p_id for update;
  if not found or not private.holds(l.origin_org, array['encargado','suplente','secretario']) then raise exception 'Not allowed'; end if;
  if l.status not in ('review','returned') then raise exception 'That step is not possible now'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter the reason'; end if;
  update public.official_letters set status = 'cancelled', decision_note = left(btrim(p_reason), 1000), decided_name = private.my_name(), decided_at = now() where id = p_id;
  perform private.audit('letter_cancel', 'organization', l.origin_org, jsonb_build_object('letter', p_id, 'title', l.title, 'reason', p_reason));
end $$;

do $$ declare f text; begin
  foreach f in array array['private.letter_steps(uuid)','private.letter_missing(uuid)','private.letter_my_step(uuid)','private.letter_sign(uuid,text,jsonb)','private.letter_advance(uuid)','private.letter_received(uuid,uuid)','private.letter_box(uuid,uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['public.letters_list(uuid)','public.letter_get(uuid,uuid)','public.letter_send(jsonb,jsonb)','public.letter_decide(uuid,uuid,boolean,text,jsonb)','public.letter_cancel(uuid,text)'] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
