-- Biblioteca de predicaciones: sermons recorded in every church, for preachers and church officers to study
-- (title, topic, Bible citations with comments, presentation). Attendance and private notes are not shown here.
-- This is also the first, free step of IDDI AI: search that only reads the church's own records.
create index if not exists services_date_idx on public.services(service_date desc);

-- Who may use the library: anyone with a position or Secretaría access, and anyone marked "Predica".
create or replace function private.can_use_sermons() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_master() or private.has_any_position() or exists (select 1 from private.read_orgs())
    or exists (select 1 from public.people pe where pe.id = private.my_person() and pe.preaches)
$$;

create or replace function public.sermons_search(p_q text, p_topic text, p_place uuid, p_offset int default 0)
returns table (id uuid, service_date date, church text, zone text, country text, title text, topic text, preacher text,
  citations jsonb, presentation_link text, presentation_file uuid, total_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  if not private.can_use_sermons() then raise exception 'Not allowed'; end if;
  if v_q is not null and length(v_q) > 100 then raise exception 'Not allowed'; end if;
  return query
  with base as (
    select s.id, s.service_date, ch.name church, z.name zone, n.name country, s.title, s.topic,
      coalesce(private.pname(s.preacher_person), s.preacher_name) preacher,
      coalesce((select jsonb_agg(jsonb_build_object('reference', c.reference, 'comment', c.comment) order by c.ord)
                from public.service_citations c where c.service_id = s.id), '[]'::jsonb) citations,
      s.presentation_link, s.presentation_file
    from public.services s join public.organizations ch on ch.id = s.church_id
    left join public.organizations z on z.id = ch.parent_id left join public.organizations n on n.id = z.parent_id
    where (s.title is not null or exists (select 1 from public.service_citations c where c.service_id = s.id))
      and (p_topic is null or s.topic = p_topic)
      and (p_place is null or s.church_id in (select private.descendants(p_place)))),
  hits as (
    select b.* from base b
    where v_q is null or b.title ilike '%' || v_q || '%' or b.preacher ilike '%' || v_q || '%' or b.church ilike '%' || v_q || '%'
      or exists (select 1 from jsonb_array_elements(b.citations) e where e ->> 'reference' ilike '%' || v_q || '%' or e ->> 'comment' ilike '%' || v_q || '%'))
  select h.id, h.service_date, h.church, h.zone, h.country, h.title, h.topic, h.preacher, h.citations, h.presentation_link, h.presentation_file,
    count(*) over () from hits h
  order by h.service_date desc, h.church
  offset greatest(coalesce(p_offset, 0), 0) limit 30;
end $$;

-- Opening a file: the usual rules, plus a sermon's presentation for anyone who may use the library.
create or replace function public.file_open(p_file uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file and status = 'active';
  if not found or not (private.file_allowed(f.purpose, f.person_id, f.organization_id, false)
      or (private.can_use_sermons() and exists (select 1 from public.services s where s.presentation_file = f.id))) then
    raise exception 'Not found';
  end if;
  return jsonb_build_object('drive_id', f.drive_file_id, 'name', f.name, 'mime', f.mime);
end $$;

revoke execute on function public.sermons_search(text, text, uuid, int) from public, anon;
grant execute on function public.sermons_search(text, text, uuid, int) to authenticated;
revoke execute on function private.can_use_sermons() from public, anon;
