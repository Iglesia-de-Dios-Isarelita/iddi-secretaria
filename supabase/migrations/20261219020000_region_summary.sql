-- Inicio for a zone, country or the international office: every church under it at a glance.
create or replace function public.region_summary(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_kind text;
begin
  select kind into v_kind from public.organizations where id = p_org;
  if v_kind is null or v_kind in ('church', 'society', 'department') or not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'churches', coalesce((
      select jsonb_agg(c order by c ->> 'name') from (
        select jsonb_build_object(
          'id', o.id, 'name', o.name, 'parent', par.name,
          'members', (select count(*) from public.people pe where pe.church_id = o.id and pe.status = 'active'),
          'last_service', (select max(s.service_date) from public.services s where s.church_id = o.id and s.society_id is null),
          'services_30', (select count(*) from public.services s where s.church_id = o.id and s.society_id is null and s.service_date > current_date - 30),
          'avg_att', (select round(avg(s.men + s.women + s.youth + s.children + s.visitors)) from public.services s
                       where s.church_id = o.id and s.society_id is null and s.service_date > current_date - 60),
          'avg_prev', (select round(avg(s.men + s.women + s.youth + s.children + s.visitors)) from public.services s
                       where s.church_id = o.id and s.society_id is null and s.service_date <= current_date - 60 and s.service_date > current_date - 120),
          'circ_pending', (select count(*) from public.circular_targets ct join public.circulars ci on ci.id = ct.circular_id
                           where ct.church_id = o.id and ct.ack_at is null and ci.withdrawn_at is null),
          'vacant', coalesce((select jsonb_agg(v.t order by v.n) from (values (1, 'encargado'), (2, 'suplente'), (3, 'secretario'), (4, 'tesorero')) v(n, t)
                       where not exists (select 1 from public.positions po where po.organization_id = o.id and po.title::text = v.t and po.end_date is null)), '[]'::jsonb),
          'fu_overdue', (select count(*) from public.followups f where f.church_id = o.id and f.status = 'pendiente' and f.created_at < now() - interval '7 days'),
          'transfers_in', (select count(*) from public.member_transfers mt where mt.to_church = o.id and mt.status = 'pendiente')) c
        from public.organizations o left join public.organizations par on par.id = o.parent_id and par.id <> p_org
        where o.id in (select private.report_churches(p_org))) x), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', lo.id, 'number', lo.number, 'church', ch.name, 'status', lo.status, 'created_at', lo.created_at) order by lo.created_at)
                from public.literature_orders lo join public.organizations ch on ch.id = lo.church_id
                where lo.supplier_id = p_org and lo.status in ('enviado', 'preparando')), '[]'::jsonb),
    'circulars', coalesce((select jsonb_agg(z order by z ->> 'sent_at' desc) from (
                select jsonb_build_object('id', ci.id, 'number', ci.number, 'title', ci.title, 'sent_at', ci.sent_at,
                  'total', (select count(*) from public.circular_targets ct where ct.circular_id = ci.id),
                  'acked', (select count(*) from public.circular_targets ct where ct.circular_id = ci.id and ct.ack_at is not null)) z
                from public.circulars ci where ci.organization_id = p_org and ci.withdrawn_at is null
                order by ci.sent_at desc limit 5) y), '[]'::jsonb));
end $$;
revoke execute on function public.region_summary(uuid) from public, anon;
grant execute on function public.region_summary(uuid) to authenticated;
