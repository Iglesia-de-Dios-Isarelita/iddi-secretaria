-- Release 1 — people and structure (Secretaría, Obreros and Congregación share this database; Finance has its own).
-- Reads go through row-level security; every write goes through a checked function that records the change.

create schema if not exists private;

-- ---------- types ----------
create type public.org_kind as enum ('international','national','zone','church','society','department');
create type public.person_status as enum ('active','inactive','moved','deceased');
create type public.position_title as enum ('encargado','suplente','secretario','tesorero','lider','otro');

-- ---------- tables ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  kind public.org_kind not null,
  name text not null check (length(btrim(name)) between 2 and 120),
  parent_id uuid references public.organizations(id),
  subtype text,                 -- society: femenil, varonil, juvenil, infantil; department: free text
  country_code text,            -- national level: USA, SV, ...
  address text, city text, state text, phone text, contact_email text, service_times text,
  is_public boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((kind = 'international') = (parent_id is null))
);
create index organizations_parent_idx on public.organizations(parent_id);

create table public.allowed_domains (domain text primary key, active boolean not null default true);
create table public.app_admins (email text primary key check (email = lower(email)));

create table public.families (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  name text not null check (length(btrim(name)) between 2 and 120),
  created_at timestamptz not null default now()
);
create index families_church_idx on public.families(church_id);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.organizations(id),
  first_name text not null check (length(btrim(first_name)) between 1 and 60),
  last_name text not null check (length(btrim(last_name)) between 1 and 60),
  sex text check (sex in ('M','F')),
  birth_date date check (birth_date is null or birth_date <= current_date),
  phone text, email text, address text,
  preferred_language text not null default 'es' check (preferred_language in ('es','en')),
  family_id uuid references public.families(id) on delete set null,
  family_role text check (family_role in ('cabeza','conyuge','hijo','hija','padre','madre','otro')),
  baptism_date date, baptism_place text, presentation_date date,
  joined_date date, came_from text,
  status public.person_status not null default 'active',
  emergency_name text, emergency_phone text, abilities text,
  admin_notes text,
  photo_path text, photo_consent_at timestamptz,
  user_id uuid unique references auth.users(id) on delete set null,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (photo_path is null or photo_consent_at is not null)
);
create unique index people_email_key on public.people (lower(email)) where email is not null;
create index people_church_idx on public.people(church_id);

create table public.memberships (
  person_id uuid not null references public.people(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  since date not null default current_date,
  primary key (person_id, organization_id)
);
create index memberships_org_idx on public.memberships(organization_id);

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id),
  organization_id uuid not null references public.organizations(id),
  title public.position_title not null,
  custom_title text check (title <> 'otro' or length(btrim(custom_title)) >= 2),
  contact_email text,
  is_public boolean not null default false,
  start_date date not null default current_date,
  end_date date, end_reason text,
  appointed_by uuid,
  created_at timestamptz not null default now()
);
create unique index positions_one_holder on public.positions(organization_id, title)
  where end_date is null and title <> 'otro';
create index positions_person_idx on public.positions(person_id) where end_date is null;
create index positions_org_idx on public.positions(organization_id) where end_date is null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  title text not null, body text,
  created_at timestamptz not null default now()
);
create index notifications_org_idx on public.notifications(organization_id, created_at desc);

create table public.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid, action text not null, entity text not null, entity_id uuid, details jsonb
);

alter table public.organizations enable row level security;
alter table public.allowed_domains enable row level security;
alter table public.app_admins enable row level security;
alter table public.families enable row level security;
alter table public.people enable row level security;
alter table public.memberships enable row level security;
alter table public.positions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;

