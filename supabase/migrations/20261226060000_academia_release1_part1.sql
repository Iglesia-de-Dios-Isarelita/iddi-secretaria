-- Academia IDDI, release 1: profile, step-by-step enrollment, the Encargado local's signed authorization, documents,
-- diagnostics, interview, confirmation and the list for IT Nacional.
-- Its tables live in the schema "academia", which the API does not expose: everything goes through public.ac_* functions.
create schema if not exists academia;
revoke all on schema academia from public, anon, authenticated;

create table academia.students (
  id uuid primary key default gen_random_uuid(),
  person_id uuid unique references public.people(id),          -- set when Secretaría already has him; name, church and jerarquía come from there
  church_id uuid not null references public.organizations(id),
  first_name text not null check (length(btrim(first_name)) between 1 and 60),
  last_name text not null check (length(btrim(last_name)) between 1 and 60),
  jerarquia text not null default 'iniciado' check (jerarquia in ('iniciado','laico','ayuda','diacono','ministro')),
  email text not null, phone text, birth_date date check (birth_date <= current_date), address text, country_origin text,
  civil_status text check (civil_status in ('soltero','casado','viudo','otro')),
  institutional_email text, email_created_at timestamptz, email_created_by text,
  profile_done_at timestamptz, created_at timestamptz not null default now());
create unique index on academia.students (lower(email));
create unique index on academia.students (lower(institutional_email)) where institutional_email is not null;
create table academia.accounts (user_id uuid primary key references auth.users(id) on delete cascade, student_id uuid not null references academia.students(id));

create table academia.staff (
  id uuid primary key default gen_random_uuid(), person_id uuid not null references public.people(id),
  organization_id uuid not null references public.organizations(id),
  role text not null check (role in ('encargado','coordinador','it','zona','maestro')),
  named_by text, started_at timestamptz not null default now(), ended_at timestamptz);
create unique index on academia.staff (person_id, organization_id, role) where ended_at is null;

create table academia.terms (
  id uuid primary key default gen_random_uuid(), national_id uuid not null references public.organizations(id),
  name text not null check (length(btrim(name)) between 2 and 80), opens_on date not null, closes_on date not null, starts_on date,
  interview boolean not null default true, created_at timestamptz not null default now(), check (closes_on >= opens_on));

create table academia.enrollments (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references academia.students(id), term_id uuid not null references academia.terms(id),
  jerarquia text not null, church_id uuid not null references public.organizations(id),
  status text not null default 'proceso' check (status in ('proceso','inscrito','no_aprobado')),
  auth_status text not null default 'pendiente' check (auth_status in ('pendiente','firmado','no_autorizado','avisado')), auth_reason text,
  interview_status text not null default 'pendiente' check (interview_status in ('pendiente','completada')), interview_on date, interview_note text, interview_by text,
  decided_at timestamptz, decided_by text, decision_note text, created_at timestamptz not null default now(), unique (student_id, term_id));
create index on academia.enrollments (term_id);

-- the documents that people sign: the text in use, per country
create table academia.texts (
  id uuid primary key default gen_random_uuid(), national_id uuid not null references public.organizations(id),
  kind text not null check (kind in ('solicitud','reglamento','correo')), title text not null, body text not null check (length(body) between 20 and 60000),
  created_by text, created_at timestamptz not null default now(), active boolean not null default true);
create unique index on academia.texts (national_id, kind) where active;

-- signed records: never changed or deleted. They keep the exact text and the student's data as they were that day.
create table academia.records (
  id uuid primary key default gen_random_uuid(), enrollment_id uuid not null references academia.enrollments(id),
  kind text not null check (kind in ('solicitud','reglamento','correo')), folio text not null unique,
  title text not null, body text not null, student jsonb not null,
  signer_name text not null, signer_role text not null, signer_email text not null, signer_person uuid, signer_user uuid not null,
  method text not null check (method in ('drawn','typed')), picture text not null, signed_at timestamptz not null default now(), unique (enrollment_id, kind));
create function academia.keep_record() returns trigger language plpgsql as $$ begin raise exception 'Signed records cannot be changed'; end $$;
create trigger keep_record before update or delete on academia.records for each row execute function academia.keep_record();
create table academia.counters (key text primary key, n int not null default 0);

create table academia.documents (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references academia.students(id),
  kind text not null check (kind in ('identificacion','nacimiento','bautismo','estudios','matrimonio')),
  name text not null, mime text not null, size_bytes bigint not null, drive_file_id text, statement boolean not null default false,
  status text not null default 'subiendo' check (status in ('subiendo','revision','aprobado','rechazado','reemplazado')),
  note text, reviewed_by text, reviewed_at timestamptz, created_by uuid not null, created_at timestamptz not null default now());
create index on academia.documents (student_id);
create table academia.views (id bigint generated always as identity primary key, document_id uuid not null, viewer text not null, at timestamptz not null default now());

create table academia.forms (
  id uuid primary key default gen_random_uuid(), national_id uuid not null references public.organizations(id),
  title text not null, intro text, questions jsonb not null, active boolean not null default false, position int not null default 1, created_at timestamptz not null default now());
create table academia.answers (
  enrollment_id uuid not null references academia.enrollments(id), form_id uuid not null references academia.forms(id),
  answers jsonb not null default '{}', points numeric, max_points numeric, submitted_at timestamptz, updated_at timestamptz not null default now(), primary key (enrollment_id, form_id));

create table academia.notes (id uuid primary key default gen_random_uuid(), student_id uuid not null references academia.students(id), body text not null check (length(btrim(body)) between 1 and 2000), by_name text not null, at timestamptz not null default now());
create table academia.notices (id uuid primary key default gen_random_uuid(), student_id uuid not null references academia.students(id), title text not null, body text, at timestamptz not null default now(), read_at timestamptz);
do $$ declare r record; begin for r in select tablename from pg_tables where schemaname='academia' loop execute format('alter table academia.%I enable row level security', r.tablename); end loop; end $$;

-- ---------- who is asking ----------
create function academia.nat(p_org uuid) returns uuid language sql stable security definer set search_path to 'public','pg_temp' as $$ select private.org_up(p_org,'national') $$;
create function academia.me() returns uuid language sql stable security definer set search_path to 'public','pg_temp' as $$ select student_id from academia.accounts where user_id = auth.uid() $$;
-- the places where this person works in Academia. Church, zone and national jobs count only with a church email.
create function academia.jobs() returns table(role text, org uuid) language sql stable security definer set search_path to 'public','pg_temp' as $$
  select 'encargado_nacional', o.id from public.organizations o where o.kind='national' and private.is_master()
  union select s.role, s.organization_id from academia.staff s where private.church_domain() and s.person_id = private.my_person() and s.ended_at is null
  union select case when o.kind='national' then 'encargado_nacional' else 'local' end, o.id from public.positions p join public.organizations o on o.id = p.organization_id
   where private.church_domain() and p.person_id = private.my_person() and p.end_date is null
     and ((o.kind='national' and p.title='encargado') or (o.kind='church' and p.title in ('encargado','suplente','secretario'))) $$;
-- nacional / zona / local for one church, or null. El Salvador has no zone level.
create function academia.level(p_church uuid) returns text language sql stable security definer set search_path to 'public','pg_temp' as $$
  select case
    when exists (select 1 from academia.jobs() j where j.role in ('encargado_nacional','encargado','coordinador') and j.org = academia.nat(p_church)) then 'nacional'
    when exists (select 1 from academia.jobs() j where j.role='zona' and j.org = private.org_up(p_church,'zone')) and not private.no_zone_officers(p_church) then 'zona'
    when exists (select 1 from academia.jobs() j where j.role='local' and j.org = p_church) then 'local' end $$;
create function academia.runs(p_nat uuid) returns boolean language sql stable security definer set search_path to 'public','pg_temp' as $$
  select exists (select 1 from academia.jobs() j where j.org = p_nat and j.role in ('encargado_nacional','encargado','coordinador')) $$;

-- name, church and jerarquía always come from Secretaría when it has him
create function academia.st(p_id uuid) returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select jsonb_build_object('id',s.id,'first_name',coalesce(pe.first_name,s.first_name),'last_name',coalesce(pe.last_name,s.last_name),
    'name',coalesce(pe.first_name||' '||pe.last_name, s.first_name||' '||s.last_name),'in_secretaria',pe.id is not null,
    'jerarquia',case when pe.id is null then s.jerarquia when ob.person_id is not null then ob.rank::text when pe.rank_pending then null else s.jerarquia end,
    'church_id',c.id,'church',c.name,'state',c.state,'zone',z.name,'zone_id',z.id,'country',n.name,'national_id',n.id,
    'email',s.email,'phone',s.phone,'birth_date',s.birth_date,'address',s.address,'country_origin',s.country_origin,'civil_status',s.civil_status,
    'institutional_email',s.institutional_email,'profile_done',s.profile_done_at is not null)
  from academia.students s left join public.people pe on pe.id=s.person_id left join public.obreros ob on ob.person_id=pe.id
    join public.organizations c on c.id=coalesce(pe.church_id,s.church_id) left join public.organizations z on z.id=private.org_up(c.id,'zone') left join public.organizations n on n.id=private.org_up(c.id,'national')
  where s.id=p_id $$;
create function academia.church(p_student uuid) returns uuid language sql stable security definer set search_path to 'public','pg_temp' as $$
  select coalesce(pe.church_id,s.church_id) from academia.students s left join public.people pe on pe.id=s.person_id where s.id=p_student $$;
create function academia.tell(p_student uuid, p_title text, p_body text) returns void language sql security definer set search_path to 'public','pg_temp' as $$
  insert into academia.notices(student_id,title,body) values (p_student,p_title,p_body) $$;
create function academia.folio(p_prefix text, p_nat uuid) returns text language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare k text := p_prefix||'-'||coalesce((select country_code from public.organizations where id=p_nat),'IDDI')||'-'||to_char(now(),'YYYY'); v int;
begin insert into academia.counters(key,n) values (k,1) on conflict (key) do update set n=academia.counters.n+1 returning n into v; return k||'-'||lpad(v::text,4,'0'); end $$;

-- the documents this student needs, with the latest file of each
create function academia.docs(p_student uuid) returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select jsonb_agg(jsonb_build_object('kind',k.kind,'id',d.id,'name',d.name,'mime',d.mime,'statement',coalesce(d.statement,false),'status',coalesce(d.status,'falta'),'note',d.note,'reviewed_by',d.reviewed_by,'reviewed_at',d.reviewed_at,'at',d.created_at) order by k.n)
  from (values (1,'identificacion'),(2,'nacimiento'),(3,'bautismo'),(4,'estudios'),(5,'matrimonio')) k(n,kind)
    join academia.students s on s.id=p_student and (k.kind<>'matrimonio' or s.civil_status='casado')
    left join lateral (select * from academia.documents x where x.student_id=p_student and x.kind=k.kind and x.status in ('revision','aprobado','rechazado') order by x.created_at desc limit 1) d on true $$;
-- the seven steps; every screen shows this same answer
create function academia.steps(p_enr uuid) returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments; v_nat uuid; d jsonb; f_all int; f_ok int; t_all int; t_ok int; a text; b text; c text; dd text; ee text; ff text; pr boolean;
begin
  select * into e from academia.enrollments where id=p_enr; v_nat := academia.nat(e.church_id);
  select profile_done_at is not null into pr from academia.students where id=e.student_id;
  a := case when pr then 'listo' else 'falta' end;
  b := case e.auth_status when 'firmado' then 'listo' when 'avisado' then 'listo' when 'no_autorizado' then 'problema' else 'espera' end;
  select count(*), count(r.id) into t_all,t_ok from academia.texts t left join academia.records r on r.enrollment_id=e.id and r.kind=t.kind where t.national_id=v_nat and t.active and t.kind<>'solicitud';
  c := case when t_ok>=t_all then 'listo' else 'falta' end;
  d := academia.docs(e.student_id);
  dd := case when not jsonb_path_exists(d,'$[*] ? (@.status != "aprobado")') then 'listo' when jsonb_path_exists(d,'$[*] ? (@.status == "rechazado")') then 'problema' when jsonb_path_exists(d,'$[*] ? (@.status == "falta")') then 'falta' else 'espera' end;
  select count(*), count(x.submitted_at) into f_all,f_ok from academia.forms f left join academia.answers x on x.form_id=f.id and x.enrollment_id=e.id where f.national_id=v_nat and f.active;
  ee := case when f_ok>=f_all then 'listo' else 'falta' end;
  ff := case when e.interview_status='completada' or not (select interview from academia.terms where id=e.term_id) then 'listo' else 'espera' end;
  return jsonb_build_object('perfil',a,'autorizacion',b,'firmas',c,'documentos',dd,'diagnosticos',ee,'entrevista',ff,
    'inscrito',case e.status when 'inscrito' then 'listo' when 'no_aprobado' then 'problema' else 'espera' end,
    'done',(select count(*) from unnest(array[a,b,c,dd,ee,ff,case when e.status='inscrito' then 'listo' end]) x where x='listo'),'ready',a='listo' and b='listo' and c='listo' and dd='listo' and ee='listo' and ff='listo');
end $$;
create function academia.row(p_enr uuid) returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select academia.st(e.student_id) || jsonb_build_object('enrollment_id',e.id,'student_id',e.student_id,'jerarquia',e.jerarquia,'term',t.name,'term_id',t.id,'status',e.status,'auth_status',e.auth_status,'auth_reason',e.auth_reason,'created_at',e.created_at,'steps',academia.steps(e.id))
  from academia.enrollments e join academia.terms t on t.id=e.term_id where e.id=p_enr $$;

create function academia.write_record(p_enr uuid, p_kind text, p_name text, p_role text, p_sig jsonb) returns text language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments; x academia.texts; v_folio text; v_nat uuid;
begin
  select * into e from academia.enrollments where id=p_enr; v_nat := academia.nat(e.church_id);
  select * into x from academia.texts where national_id=v_nat and kind=p_kind and active; if not found then raise exception 'This document is not published yet'; end if;
  if p_sig is null or coalesce(p_sig->>'method','') not in ('drawn','typed') or coalesce(p_sig->>'picture','') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' or length(p_sig->>'picture') > 200000 then raise exception 'Sign first'; end if;
  if p_sig->>'method'='typed' and lower(btrim(coalesce(p_sig->>'typed_name',''))) <> lower(btrim(p_name)) then raise exception 'The typed name does not match your profile'; end if;
  v_folio := academia.folio(case p_kind when 'solicitud' then 'SOL' when 'reglamento' then 'REG' else 'COR' end, v_nat);
  insert into academia.records(enrollment_id,kind,folio,title,body,student,signer_name,signer_role,signer_email,signer_person,signer_user,method,picture)
  values (p_enr,p_kind,v_folio,x.title,x.body,academia.st(e.student_id)||jsonb_build_object('jerarquia',e.jerarquia),p_name,p_role,auth.jwt()->>'email',private.my_person(),auth.uid(),p_sig->>'method',p_sig->>'picture');
  perform private.audit('academia_sign','academia',p_enr,jsonb_build_object('kind',p_kind,'folio',v_folio,'by',p_name));
  return v_folio;
exception when unique_violation then raise exception 'This step is already signed';
end $$;
-- may this person sign the authorization? The Encargado (or Suplente) of the church, never for himself; if the student is the one in charge, the level above.
create function academia.can_authorize(p_enr uuid) returns boolean language sql stable security definer set search_path to 'public','pg_temp' as $$
  select e.auth_status in ('pendiente','no_autorizado') and e.status='proceso' and private.church_domain() and private.my_person() is not null and private.my_person() is distinct from s.person_id
    and (exists (select 1 from public.positions p where p.person_id=private.my_person() and p.organization_id=e.church_id and p.end_date is null and p.title in ('encargado','suplente'))
      or (exists (select 1 from public.positions p where p.person_id=s.person_id and p.organization_id=e.church_id and p.end_date is null and p.title='encargado') and academia.level(e.church_id) in ('zona','nacional')))
  from academia.enrollments e join academia.students s on s.id=e.student_id where e.id=p_enr $$;
do $$ declare r record; begin
  for r in select p.oid::regprocedure f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='academia' loop execute format('revoke all on function %s from public, anon, authenticated', r.f); end loop; end $$;

-- the request that was printed and signed by hand (Formato de inscripción EUA); the 7.5 is for aspirantes and Obreros Laicos, 8.0 for Ayudas
insert into academia.texts(national_id,kind,title,body,created_by)
select id,'solicitud','Solicitud de inscripción: Capacitación Ministerial',
$t$Consideraciones importantes:

• Los varones que deseen ingresar al ministerio deberán acreditar el Curso de Iniciación Ministerial impartido por el Departamento Educativo Internacional, por lo que no podrán realizar una dirección de culto, impartir escuela sabática o predicar, hasta que no hayan completado su formación ministerial.

• Así mismo, para ser propuesto al reconocimiento de Obrero Laico se deberá contar con Certificado de Término y promedio final de 7.5 en el Curso de Iniciación Ministerial ofertado por el Departamento Educativo Internacional, atendiendo a lo indicado en el Reglamento General de Exaltaciones, punto 6, 7 y 8, integrado en el Manual de Ceremonias de la Iglesia de Dios (Israelita).

• Una vez completado el Curso de Iniciación Ministerial el aspirante al ministerio podrá ser nombrado como Obrero Laico, si es que cumple con los requisitos establecidos en el Reglamento de Exaltaciones, por lo que una vez reconocido, podrá ser asignado a una localidad para ser integrado en los roles de dirección de culto, impartición de escuelas sabáticas y predicación, además de ingresar a las reuniones ministeriales y capacitación del ministerio activo, respetando en todo momento las indicaciones de las autoridades locales.

• En el caso de los hermanos con la jerarquía de Ayuda, para poder ser considerados por el encargado de su localidad a una exaltación a la siguiente jerarquía deberán contar con el Certificado de Término y un promedio final de 8.0, solicitud que dependerá de su testimonio personal y del servicio que brinda a la iglesia.

Firmo el presente documento como compromiso de concluir cada uno de los módulos que componen el Programa de estudios del Curso de Iniciación Ministerial.$t$,'Formato de inscripción EUA'
from public.organizations where kind='national' and country_code='USA';
