-- Notices that pop up on the phone (Web Push) for Secretaría, Obreros and Congregación. Edge Function: supabase/functions/push.
-- The locked screen shows only the title of the notice.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
end $$;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app text not null check (app in ('secretaria','obreros','congregacion','finanzas')),
  endpoint text not null unique, p256dh text not null, auth text not null,
  language text not null default 'es' check (language in ('es','en')),
  created_at timestamptz not null default now(), seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions(user_id, app);
alter table public.push_subscriptions enable row level security;   -- no policies: only the functions below
revoke all on public.push_subscriptions from anon, authenticated;

-- this phone wants notices. Only the real push services of the phone and browser makers are accepted as addresses.
create or replace function public.push_subscribe(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_end text := p ->> 'endpoint';
begin
  if v_uid is null then raise exception 'Not allowed'; end if;
  if v_end is null or length(v_end) > 1000 or v_end !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
     or coalesce(p ->> 'p256dh', '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p ->> 'auth', '') !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'This device cannot receive notices'; end if;
  insert into public.push_subscriptions(user_id, app, endpoint, p256dh, auth, language)
  values (v_uid, p ->> 'app', v_end, p ->> 'p256dh', p ->> 'auth', case when p ->> 'language' = 'en' then 'en' else 'es' end)
  on conflict (endpoint) do update set user_id = v_uid, app = excluded.app, p256dh = excluded.p256dh, auth = excluded.auth, language = excluded.language, seen_at = now();
  delete from public.push_subscriptions where user_id = v_uid and id not in (select id from public.push_subscriptions where user_id = v_uid order by seen_at desc limit 12);
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- only the "push" Edge Function (service role): our key pair, kept in Vault, and phones that no longer exist
create or replace function public.push_keys(p_new jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text;
begin
  perform pg_advisory_xact_lock(hashtext('push_keys'));
  select decrypted_secret into v from vault.decrypted_secrets where name = 'push_keys';
  if v is null and p_new is not null then perform vault.create_secret(p_new::text, 'push_keys', 'Web Push key pair'); v := p_new::text; end if;
  return v::jsonb;
end $$;
create or replace function public.push_gone(p_endpoints text[]) returns void
language sql security definer set search_path = public, pg_temp as $$ delete from public.push_subscriptions where endpoint = any(p_endpoints) $$;

do $$ begin
  if to_regclass('vault.secrets') is not null and not exists (select 1 from vault.secrets where name = 'push_hook') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_hook', 'The database shows this to the push function');
  end if;
end $$;

-- after a new notice: tell the "push" function. It never stops or slows what the person was doing.
create or replace function private.push_send(p_source text, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_secret text;
begin
  if not exists (select 1 from public.push_subscriptions) then return; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_hook';
  perform net.http_post(url := 'https://djtxsjqjlbkadkixdulg.supabase.co/functions/v1/push', body := jsonb_build_object('source', p_source, 'id', p_id, 'actor', auth.uid()),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret), timeout_milliseconds := 20000);
exception when others then raise warning 'push not sent: %', sqlerrm;
end $$;
create or replace function private.push_trigger() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin perform private.push_send(tg_argv[0], new.id); return null; end $$;

-- who hears about one notice, and with what words. The person who caused it is left out.
create or replace function public.push_targets(p_secret text, p_source text, p_id uuid, p_actor uuid) returns table (endpoint text, p256dh text, auth text, title text, body text, link text, tag text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'push_hook') then raise exception 'Not allowed'; end if;
  return query
  with staff as (   -- people whose church email still counts and whose access is not blocked
    select pe.id pid, u.id uid from public.people pe join auth.users u on u.id = pe.user_id
    where pe.status = 'active' and pe.access_blocked_at is null
      and exists (select 1 from public.allowed_domains d where d.active and d.domain = split_part(lower(u.email), '@', 2))),
  heads as (select s.uid, p.organization_id org, p.title::text title from public.positions p join staff s on s.pid = p.person_id
    where p.end_date is null and p.title in ('encargado','suplente','secretario')),
  t as (
    -- to one person: in Obreros when he has it on a phone, otherwise in Secretaría
    select pe.user_id uid, a.app, n.title ttl, n.title ttl_en,
      case when a.app = 'obreros' then case n.link when '#/mis-predicaciones' then '#/agenda' when '#/salidas' then '#/solicitudes' when '#/traslado' then '#/solicitudes' else n.link end
           else case when n.link in ('#/agenda','#/salidas','#/traslado','#/expediente') then '#/mis-predicaciones' else n.link end end lnk
    from public.person_notices n join public.people pe on pe.id = n.person_id and pe.status = 'active' and pe.access_blocked_at is null
      cross join lateral (select case when exists (select 1 from public.push_subscriptions s where s.user_id = pe.user_id and s.app = 'obreros') then 'obreros' else 'secretaria' end app) a
    where p_source = 'person' and n.id = p_id
    union
    -- to a place: whoever sees that place's notices in Secretaría (same rule as private.admin_orgs)
    select w.uid, 'secretaria', n.title, n.title, coalesce(n.link, '#/inicio')
    from public.notifications n join public.organizations o on o.id = n.organization_id
      join (select h.uid, h.org from heads h
            union select s.uid, a.organization_id from public.app_access a join staff s on s.pid = a.person_id where a.ended_at is null and a.app = 'secretaria' and a.role = 'ayudante'
            union select u.id, i.id from public.app_admins m join auth.users u on lower(u.email) = m.email join public.organizations i on i.kind = 'international') w on w.org = n.organization_id
    where p_source = 'org' and n.id = p_id and o.kind in ('international','national','zone','church')
    union
    -- a published announcement: the members who can read it (same rule as cg_announcements)
    select pe.user_id, 'congregacion', a.title, a.title, '#/anuncios'
    from public.announcements a join public.people pe on pe.user_id is not null and pe.status = 'active' and pe.access_blocked_at is null
    where p_source = 'announcement' and a.id = p_id and a.status = 'published' and (a.expires_on is null or a.expires_on >= current_date)
      and (a.organization_id in (select private.ancestors(pe.church_id)) or exists (select 1 from public.memberships m where m.person_id = pe.id and m.organization_id = a.organization_id))
      and (a.society_subtype is null or exists (select 1 from public.memberships m join public.organizations so on so.id = m.organization_id where m.person_id = pe.id and so.subtype = a.society_subtype))
    union
    -- an announcement waiting for approval: whoever approves at that level
    select h.uid, 'congregacion', 'Anuncio por aprobar', 'Announcement to approve', '#/publicar'
    from public.announcements a join public.organizations lo on lo.id = private.level_org(a.organization_id) join heads h on h.org = lo.id
    where p_source = 'announcement' and a.id = p_id and a.status = 'pending'
      and h.title = any(case lo.kind when 'church' then array['encargado','suplente'] when 'zone' then array['secretario'] else array['encargado','secretario'] end)
    union
    select h.uid, 'congregacion', 'Nueva petición de oración', 'New prayer request', '#/peticiones'
    from public.prayer_requests r join heads h on h.org = r.church_id where p_source = 'prayer' and r.id = p_id and (h.title in ('encargado','suplente') or not r.only_encargado)
    union
    select h.uid, 'congregacion', 'Un miembro pide corregir sus datos', 'A member asks to correct their details', '#/peticiones'
    from public.correction_requests r join heads h on h.org = r.church_id where p_source = 'correction' and r.id = p_id)
  select s.endpoint, s.p256dh, s.auth, case when s.language = 'en' then t.ttl_en else t.ttl end,
    case when s.language = 'en' then 'Tap to see it' else 'Toque para verlo' end, coalesce(t.lnk, '#/inicio'), p_source || ':' || p_id
  from t join public.push_subscriptions s on s.user_id = t.uid and s.app = t.app
  where t.uid is distinct from p_actor;
end $$;

create or replace trigger push_person after insert on public.person_notices for each row execute function private.push_trigger('person');
create or replace trigger push_org after insert on public.notifications for each row execute function private.push_trigger('org');
create or replace trigger push_announcement after update of status on public.announcements for each row when (old.status is distinct from new.status and new.status in ('pending','published')) execute function private.push_trigger('announcement');
create or replace trigger push_prayer after insert on public.prayer_requests for each row execute function private.push_trigger('prayer');
create or replace trigger push_correction after insert on public.correction_requests for each row execute function private.push_trigger('correction');

do $$ declare f text; begin
  foreach f in array array['public.push_keys(jsonb)','public.push_gone(text[])','public.push_targets(text,text,uuid,uuid)','private.push_send(text,uuid)','private.push_trigger()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['public.push_keys(jsonb)','public.push_gone(text[])','public.push_targets(text,text,uuid,uuid)'] loop execute 'grant execute on function ' || f || ' to service_role'; end loop;
  foreach f in array array['public.push_subscribe(jsonb)','public.push_unsubscribe(text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
