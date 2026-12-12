-- Files live in the church's Google Shared drive. The database keeps one row per file and decides who may
-- save, open or remove it; the "drive" Edge Function does the Google part only after these checks pass.

create table public.files (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  purpose text not null check (purpose in ('photo','person_document','org_document')),
  person_id uuid references public.people(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  drive_file_id text,
  status text not null default 'pending' check (status in ('pending','active','removed')),
  removed_at timestamptz
);
create index files_person on public.files(person_id) where status = 'active';
create index files_org on public.files(organization_id) where status = 'active';
alter table public.files enable row level security;
-- no direct table access: everything through the functions below

-- Folder names from the top of the structure down to this organization: International / USA / Suroeste / Oakland
create or replace function private.org_path(p_org uuid) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive t(id, parent_id, name, depth) as (
    select id, parent_id, name, 0 from public.organizations where id = p_org
    union all select o.id, o.parent_id, o.name, t.depth + 1 from public.organizations o join t on o.id = t.parent_id)
  select array_agg(name order by depth desc) from t
$$;

-- Who may save or open a file of this kind.
create or replace function private.file_allowed(p_purpose text, p_person uuid, p_org uuid, p_write boolean) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case p_purpose
    when 'photo' then exists (select 1 from public.people pe where pe.id = p_person and private.can_manage(pe.church_id))
    when 'person_document' then exists (select 1 from public.people pe where pe.id = p_person
                                  and (private.can_manage(pe.church_id) or pe.id = private.my_person()))
    when 'org_document' then private.can_manage(p_org)
    else false end
$$;

-- Step 1 of an upload: check permission, register the file, and say which folder it goes in.
create or replace function public.file_begin(p_purpose text, p_person uuid, p_org uuid, p_name text, p_mime text, p_size bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
  values (auth.uid(), p_purpose, case when p_purpose = 'org_document' then null else p_person end, v_org, left(p_name, 200), p_mime, p_size)
  returning id into v_id;
  v_path := private.org_path(v_org);
  v_path := v_path || case p_purpose when 'photo' then array['Personas', v_who, 'Fotos']
                                     when 'person_document' then array['Personas', v_who, 'Documentos']
                                     else array['Documentos'] end;
  return jsonb_build_object('file_id', v_id, 'folders', to_jsonb(v_path));
end $$;

-- Step 2: the Edge Function reports the Google file id; the upload counts only now.
create or replace function public.file_finish(p_file uuid, p_drive_id text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file and status = 'pending' and created_by = auth.uid();
  if not found then raise exception 'Not found'; end if;
  update public.files set drive_file_id = p_drive_id, status = 'active' where id = p_file;
  perform private.audit('file_upload', 'file', p_file, jsonb_build_object('purpose', f.purpose, 'name', f.name, 'person', f.person_id));
end $$;

-- Opening a file: returns the Google id only to someone allowed to see it.
create or replace function public.file_open(p_file uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file and status = 'active';
  if not found or not private.file_allowed(f.purpose, f.person_id, f.organization_id, false) then raise exception 'Not found'; end if;
  return jsonb_build_object('drive_id', f.drive_file_id, 'name', f.name, 'mime', f.mime);
end $$;

create or replace function public.file_remove(p_file uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file and status <> 'removed';
  if not found or not private.file_allowed(f.purpose, f.person_id, f.organization_id, true) then raise exception 'Not found'; end if;
  update public.files set status = 'removed', removed_at = now() where id = p_file;
  update public.people set photo_path = null, photo_consent_at = null where photo_path = 'file:' || p_file::text;
  perform private.audit('file_remove', 'file', p_file, jsonb_build_object('name', f.name));
  return f.drive_file_id;
end $$;

-- Files list for a person or an organization.
create or replace function public.files_list(p_person uuid, p_org uuid) returns table (id uuid, purpose text, name text, mime text, size_bytes bigint, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.id, f.purpose, f.name, f.mime, f.size_bytes, f.created_at from public.files f
  where f.status = 'active' and f.purpose <> 'photo'
    and ((p_person is not null and f.person_id = p_person) or (p_person is null and f.organization_id = p_org and f.purpose = 'org_document'))
    and private.file_allowed(f.purpose, f.person_id, f.organization_id, false)
  order by f.created_at desc
$$;

-- Photo: now points at a file ("file:<id>") instead of a Supabase storage path. Consent still required.
create or replace function public.person_photo_set(p_person uuid, p_path text, p_consent boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_church uuid; v_file uuid;
begin
  select church_id into v_church from public.people where id = p_person;
  if v_church is null or not private.can_manage(v_church) then raise exception 'Not allowed'; end if;
  if p_path is null then
    update public.people set photo_path = null, photo_consent_at = null where id = p_person;
  else
    if not coalesce(p_consent, false) then raise exception 'The person must give consent for the photo'; end if;
    if p_path not like 'file:%' then raise exception 'Not allowed'; end if;
    v_file := substr(p_path, 6)::uuid;
    if not exists (select 1 from public.files where id = v_file and person_id = p_person and purpose = 'photo' and status = 'active') then raise exception 'Not found'; end if;
    update public.files set status = 'removed', removed_at = now()
      where person_id = p_person and purpose = 'photo' and status = 'active' and id <> v_file;
    update public.people set photo_path = p_path, photo_consent_at = now() where id = p_person;
  end if;
  perform private.audit('photo', 'person', p_person, jsonb_build_object('removed', p_path is null));
end $$;

-- Pending uploads older than a day never finished: clean them up when anyone starts a new one.
create or replace function private.files_tidy() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.files where status = 'pending' and created_at < now() - interval '1 day';
  return null;
end $$;
create trigger files_tidy after insert on public.files for each statement execute function private.files_tidy();

revoke execute on function private.files_tidy() from authenticated;
revoke execute on function public.file_begin(text,uuid,uuid,text,text,bigint), public.file_finish(uuid,text), public.file_open(uuid),
  public.file_remove(uuid), public.files_list(uuid,uuid) from public, anon;
grant execute on function public.file_begin(text,uuid,uuid,text,text,bigint), public.file_finish(uuid,text), public.file_open(uuid),
  public.file_remove(uuid), public.files_list(uuid,uuid) to authenticated;
grant execute on function private.org_path(uuid), private.file_allowed(text,uuid,uuid,boolean) to authenticated;
