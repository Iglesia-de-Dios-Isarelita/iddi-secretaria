-- Release 6 (reports): statistics by church for any period, monthly trends, topics not preached (doctrinal gaps)
-- and missing service records. Read-only; a person sees only the places they can read.

create or replace function private.report_churches(p_org uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select o.id from public.organizations o
  where o.kind = 'church' and o.active and o.id in (select private.descendants(p_org)) and private.can_read_org(p_org)
$$;

-- One row per church: members, new members, baptisms, presentations, services, attendance, visitors,
-- meetings with attendance taken, circulars not acknowledged, months in the period without any service recorded.
create or replace function public.report_stats(p_org uuid, p_from date, p_to date)
returns table(church_id uuid, church text, zone text, members int, new_members int, baptisms int, presentations int, services int,
              attendance int, avg_attendance int, visitors int, meetings int, circulars_pending int, last_service date, months_missing int, months int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  if p_to < p_from or p_to - p_from > 3700 then raise exception 'Choose a period of up to ten years'; end if;
  return query
  with ch as (select o.id, o.name, z.name as zname from public.organizations o left join public.organizations z on z.id = o.parent_id
              where o.id in (select private.report_churches(p_org))),
  mon as (select generate_series(date_trunc('month', p_from), date_trunc('month', least(p_to, current_date)), interval '1 month')::date m),
  sv as (select s.church_id, count(*)::int n, sum(s.men + s.women + s.youth + s.children + s.visitors)::int att, sum(s.visitors)::int vis, max(s.service_date) last,
                count(distinct date_trunc('month', s.service_date))::int mcount
         from public.services s where s.service_date between p_from and p_to and s.church_id in (select id from ch) group by s.church_id)
  select ch.id, ch.name, ch.zname,
    (select count(*) from public.people p where p.church_id = ch.id and p.status = 'active')::int,
    (select count(*) from public.people p where p.church_id = ch.id and coalesce(p.joined_date, p.created_at::date) between p_from and p_to)::int,
    (select count(*) from public.ceremonies c where c.church_id = ch.id and c.kind = 'bautismo' and c.ceremony_date between p_from and p_to)::int,
    (select count(*) from public.ceremonies c where c.church_id = ch.id and c.kind = 'presentacion' and c.ceremony_date between p_from and p_to)::int,
    coalesce(sv.n, 0), coalesce(sv.att, 0), case when coalesce(sv.n, 0) > 0 then round(sv.att::numeric / sv.n)::int else 0 end, coalesce(sv.vis, 0),
    (select count(distinct (n.meeting_id, n.occurrence)) from (
        select a.meeting_id, a.occurrence from public.meeting_attendance a join public.meetings mt on mt.id = a.meeting_id
        where mt.organization_id in (select private.descendants(ch.id)) and a.occurrence between p_from and p_to
        union select mn.meeting_id, mn.occurrence from public.meeting_notes mn join public.meetings mt on mt.id = mn.meeting_id
        where mt.organization_id in (select private.descendants(ch.id)) and mn.occurrence between p_from and p_to) n)::int,
    (select count(*) from public.circular_targets t join public.circulars c on c.id = t.circular_id where t.church_id = ch.id and t.ack_at is null and c.withdrawn_at is null)::int,
    (select max(s.service_date) from public.services s where s.church_id = ch.id),
    ((select count(*) from mon) - coalesce(sv.mcount, 0))::int,
    (select count(*) from mon)::int
  from ch left join sv on sv.church_id = ch.id
  order by ch.zname, ch.name;
end $$;

-- Month by month for the whole place: services, average attendance, visitors, baptisms, new members, and topics.
create or replace function public.report_trends(p_org uuid, p_months int default 12)
returns table(month date, services int, avg_attendance int, visitors int, baptisms int, new_members int,
              profetico int, evangelismo int, puntos_de_fe int, parabolas int, sin_tema int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query
  with ch as (select private.report_churches(p_org) id),
  mon as (select generate_series(date_trunc('month', current_date) - make_interval(months => least(greatest(p_months, 1), 60) - 1), date_trunc('month', current_date), interval '1 month')::date m)
  select mon.m,
    (select count(*) from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m)::int,
    coalesce((select round(avg(s.men + s.women + s.youth + s.children + s.visitors))::int from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m), 0),
    coalesce((select sum(s.visitors)::int from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m), 0),
    (select count(*) from public.ceremonies c where c.church_id in (select id from ch) and c.kind = 'bautismo' and date_trunc('month', c.ceremony_date) = mon.m)::int,
    (select count(*) from public.people p where p.church_id in (select id from ch) and date_trunc('month', coalesce(p.joined_date, p.created_at::date)) = mon.m)::int,
    (select count(*) from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m and s.topic = 'profetico')::int,
    (select count(*) from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m and s.topic = 'evangelismo')::int,
    (select count(*) from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m and s.topic = 'puntos_de_fe')::int,
    (select count(*) from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m and s.topic = 'parabolas')::int,
    (select count(*) from public.services s where s.church_id in (select id from ch) and date_trunc('month', s.service_date) = mon.m and s.topic is null)::int
  from mon order by mon.m;
end $$;

-- For each church: how many services of each topic in the last months, and when each topic was last preached.
create or replace function public.report_topics(p_org uuid, p_months int default 6)
returns table(church_id uuid, church text, zone text, services int, profetico int, evangelismo int, puntos_de_fe int, parabolas int,
              last_profetico date, last_evangelismo date, last_puntos_de_fe date, last_parabolas date)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_from date := (date_trunc('month', current_date) - make_interval(months => least(greatest(p_months, 1), 60) - 1))::date;
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query
  select o.id, o.name, z.name,
    (select count(*) from public.services s where s.church_id = o.id and s.service_date >= v_from)::int,
    (select count(*) from public.services s where s.church_id = o.id and s.service_date >= v_from and s.topic = 'profetico')::int,
    (select count(*) from public.services s where s.church_id = o.id and s.service_date >= v_from and s.topic = 'evangelismo')::int,
    (select count(*) from public.services s where s.church_id = o.id and s.service_date >= v_from and s.topic = 'puntos_de_fe')::int,
    (select count(*) from public.services s where s.church_id = o.id and s.service_date >= v_from and s.topic = 'parabolas')::int,
    (select max(s.service_date) from public.services s where s.church_id = o.id and s.topic = 'profetico'),
    (select max(s.service_date) from public.services s where s.church_id = o.id and s.topic = 'evangelismo'),
    (select max(s.service_date) from public.services s where s.church_id = o.id and s.topic = 'puntos_de_fe'),
    (select max(s.service_date) from public.services s where s.church_id = o.id and s.topic = 'parabolas')
  from public.organizations o left join public.organizations z on z.id = o.parent_id
  where o.id in (select private.report_churches(p_org))
  order by z.name, o.name;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.report_stats(uuid,date,date)','public.report_trends(uuid,int)','public.report_topics(uuid,int)','private.report_churches(uuid)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
