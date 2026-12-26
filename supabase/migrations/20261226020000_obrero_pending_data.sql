-- Obreros brought in from the Departamento Educativo's 2026 sheet: nothing is guessed. A missing jerarquía or a
-- missing date stays empty and shows as a pending task for the local or zone Secretaría.
alter table public.obreros alter column since drop not null, alter column since drop default;
alter table public.obrero_ranks alter column from_date drop not null;
alter table public.people
  add column if not exists personal_email text check (personal_email is null or personal_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column if not exists rank_pending boolean not null default false;
comment on column public.people.personal_email is 'Contact email only. It never opens an app: sign-in uses people.email.';
comment on column public.people.rank_pending is 'Known to be an obrero, but his jerarquía still has to be confirmed (obrero_save clears it).';
create unique index if not exists people_personal_email_key on public.people (lower(personal_email)) where personal_email is not null;

-- what still has to be confirmed under a church, zone or country
create or replace function public.obrero_pending(p_org uuid)
returns table(person_id uuid, name text, church_id uuid, church text, rank public.obrero_rank, need text, phone text, can_edit boolean)
language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
#variable_conflict use_column
begin
  if not private.can_read_org(p_org) then raise exception 'Not allowed'; end if;
  return query
  select pe.id, pe.first_name || ' ' || pe.last_name, c.id, c.name, o.rank, case when o.person_id is null then 'rank' else 'since' end, pe.phone, private.can_manage(c.id)
  from public.people pe join public.organizations c on c.id = pe.church_id left join public.obreros o on o.person_id = pe.id
  where pe.status = 'active' and pe.church_id in (select d from private.descendants(p_org) d)
    and ((o.person_id is null and pe.rank_pending) or (o.person_id is not null and o.since is null))
  order by 6, c.name, pe.last_name, pe.first_name;
end $$;

-- write the confirmed date of the current jerarquía; only while it is empty
create or replace function public.obrero_since_set(p_person uuid, p_since date)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_church uuid; o public.obreros;
begin
  select church_id into v_church from public.people where id = p_person and status = 'active';
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if p_since is null or p_since > current_date then raise exception 'Check the dates'; end if;
  select * into o from public.obreros where person_id = p_person for update;
  if not found then raise exception 'This person is not registered as an obrero'; end if;
  if o.since is not null then raise exception 'That step is not possible now'; end if;
  update public.obreros set since = p_since where person_id = p_person;
  update public.obrero_ranks set from_date = p_since where person_id = p_person and rank = o.rank and from_date is null;
  perform private.audit('obrero_update', 'person', p_person, jsonb_build_object('rank', o.rank, 'since', p_since));
end $$;

-- same as before, except: an unknown date stays empty (it used to become today), and it closes the pending jerarquía
create or replace function public.obrero_save(p_person uuid, p_rank public.obrero_rank, p_since date, p_notes text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_church uuid; v_old public.obreros;
begin
  select church_id into v_church from public.people where id = p_person and status = 'active';
  if v_church is null then raise exception 'Choose an active person'; end if;
  if not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  select * into v_old from public.obreros where person_id = p_person;
  if v_old.person_id is not null and v_old.rank <> p_rank and not private.zone_admin_for(v_church) then
    raise exception 'Only the zone changes a rank, through a promotion';
  end if;
  insert into public.obreros(person_id, rank, since, notes) values (p_person, p_rank, p_since, nullif(btrim(p_notes), ''))
  on conflict (person_id) do update set rank = excluded.rank, since = case when obreros.rank = excluded.rank then coalesce(excluded.since, obreros.since) else excluded.since end, notes = excluded.notes;
  if v_old.person_id is null or v_old.rank <> p_rank then
    insert into public.obrero_ranks(person_id, rank, from_date, note) values (p_person, p_rank, p_since, case when v_old.person_id is null then 'Registro inicial' else 'Corrección de la zona' end);
  end if;
  update public.people set rank_pending = false, preaches = (select status = 'active' from public.obreros where person_id = p_person) where id = p_person;
  perform private.audit(case when v_old.person_id is null then 'obrero_add' else 'obrero_update' end, 'person', p_person, jsonb_build_object('rank', p_rank));
end $$;
revoke all on function public.obrero_pending(uuid), public.obrero_since_set(uuid, date) from public, anon;
grant execute on function public.obrero_pending(uuid), public.obrero_since_set(uuid, date) to authenticated;
