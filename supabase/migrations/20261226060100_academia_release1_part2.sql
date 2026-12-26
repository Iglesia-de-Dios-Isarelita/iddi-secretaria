-- Academia IDDI, release 1, part 2: who may open an account, and every function the app calls.
-- ---------- sign-in ----------
-- Same rule as before, plus: contact emails of active people, institutional emails given by Academia, and anyone while a term is open.
-- A new account without a record in Secretaría sees nothing in the other apps.
create or replace function private.on_auth_user_created() returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_email text := lower(new.email);
begin
  if exists (select 1 from public.people where v_email in (lower(email),lower(personal_email)) and access_blocked_at is not null) then raise exception 'This account has been blocked'; end if;
  if exists (select 1 from public.allowed_domains where active and domain = split_part(v_email,'@',2)) and exists (select 1 from public.app_admins where email=v_email) then null;
  elsif exists (select 1 from public.people pe where v_email in (lower(pe.email),lower(pe.personal_email)) and pe.status='active') then null;
  elsif exists (select 1 from academia.students where lower(institutional_email)=v_email) then null;
  elsif exists (select 1 from academia.terms where current_date between opens_on and closes_on) then null;
  else raise exception 'This email has not been invited to Secretaría IDDI'; end if;
  update public.people set user_id=new.id where lower(email)=v_email and user_id is null;
  return new;
end $$;

create function public.ac_context() returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare u auth.users; v_s uuid; pe public.people;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  select * into u from auth.users where id=auth.uid(); v_s := academia.me();
  if v_s is null and u.email_confirmed_at is not null then      -- the email was proved, so it may claim its record
    select id into v_s from academia.students where lower(u.email) in (lower(email),lower(institutional_email)) limit 1;
    if v_s is null then select s.id into v_s from academia.students s join public.people p on p.id=s.person_id where p.user_id=u.id or lower(p.personal_email)=lower(u.email) limit 1; end if;
    if v_s is null then
      select * into pe from public.people p where (p.user_id=u.id or lower(p.personal_email)=lower(u.email)) and p.status='active' and p.access_blocked_at is null
        and (p.rank_pending or exists (select 1 from public.obreros o where o.person_id=p.id)) limit 1;
      if pe.id is not null then
        insert into academia.students(person_id,church_id,first_name,last_name,email,phone,birth_date,address,jerarquia)
        values (pe.id,pe.church_id,pe.first_name,pe.last_name,lower(coalesce(pe.personal_email,u.email)),pe.phone,pe.birth_date,pe.address,coalesce((select rank::text from public.obreros where person_id=pe.id),'laico')) returning id into v_s;
      end if;
    end if;
    if v_s is not null then insert into academia.accounts(user_id,student_id) values (u.id,v_s) on conflict do nothing; end if;
  end if;
  return jsonb_build_object('email',u.email,'name',private.my_name(),'student',case when v_s is not null then academia.st(v_s) end,'master',private.is_master(),
    'jobs',coalesce((select jsonb_agg(jsonb_build_object('role',j.role,'org',o.id,'name',o.name,'kind',o.kind)) from academia.jobs() j join public.organizations o on o.id=j.org),'[]'),
    'language',(select language from public.user_preferences where user_id=u.id));
end $$;
create function public.ac_churches() returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'state',c.state,'zone',z.name,'country',n.name,'national_id',n.id) order by n.name,z.name,c.name),'[]')
  from public.organizations c join public.organizations z on z.id=c.parent_id join public.organizations n on n.id=z.parent_id where c.kind='church' and c.active and z.active and auth.uid() is not null $$;

-- ---------- student ----------
create function public.ac_profile_save(p jsonb) returns uuid language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_s uuid := academia.me(); u auth.users; v_person uuid; v_church uuid := nullif(p->>'church_id','')::uuid; v_j text := p->>'jerarquia';
begin
  select * into u from auth.users where id=auth.uid(); if u.id is null or u.email_confirmed_at is null then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p->>'phone'),'')='' or nullif(p->>'birth_date','') is null or coalesce(btrim(p->>'address'),'')='' or coalesce(btrim(p->>'country_origin'),'')='' or coalesce(p->>'civil_status','')='' then raise exception 'Complete every field'; end if;
  if (p->>'birth_date')::date > current_date - interval '12 years' then raise exception 'Check the birth date'; end if;
  if v_s is null then
    if coalesce(btrim(p->>'first_name'),'')='' or coalesce(btrim(p->>'last_name'),'')='' then raise exception 'Enter first and last name'; end if;
    if not exists (select 1 from public.organizations where id=v_church and kind='church' and active) then raise exception 'Choose the church'; end if;
    -- somebody new is an Obrero Iniciado; another jerarquía must already be in Secretaría
    insert into academia.students(church_id,first_name,last_name,email,jerarquia) values (v_church,btrim(p->>'first_name'),btrim(p->>'last_name'),lower(u.email),'iniciado') returning id into v_s;
    insert into academia.accounts(user_id,student_id) values (u.id,v_s);
  else
    select person_id into v_person from academia.students where id=v_s;
    if v_person is null and not exists (select 1 from academia.enrollments where student_id=v_s) then
      if not exists (select 1 from public.organizations where id=v_church and kind='church' and active) then raise exception 'Choose the church'; end if;
      update academia.students set first_name=btrim(p->>'first_name'),last_name=btrim(p->>'last_name'),church_id=v_church where id=v_s;
    end if;
  end if;
  update academia.students set phone=btrim(p->>'phone'),birth_date=(p->>'birth_date')::date,address=btrim(p->>'address'),country_origin=btrim(p->>'country_origin'),civil_status=p->>'civil_status',profile_done_at=coalesce(profile_done_at,now()) where id=v_s;
  return v_s;
end $$;
create function public.ac_enroll(p_term uuid) returns uuid language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_s uuid := academia.me(); s jsonb; v_id uuid; v_need boolean;
begin
  s := academia.st(v_s); if s is null or not (s->>'profile_done')::boolean then raise exception 'Complete your profile first'; end if;
  if not exists (select 1 from academia.terms where id=p_term and national_id=(s->>'national_id')::uuid and current_date between opens_on and closes_on) then raise exception 'Enrollment is closed'; end if;
  v_need := coalesce(s->>'jerarquia','?') not in ('diacono','ministro');
  insert into academia.enrollments(student_id,term_id,church_id,jerarquia,auth_status) values (v_s,p_term,(s->>'church_id')::uuid,coalesce(s->>'jerarquia','por_confirmar'),case when v_need then 'pendiente' else 'avisado' end) returning id into v_id;
  perform private.notify_org((s->>'church_id')::uuid, case when v_need then 'Academia: inscripción por firmar' else 'Academia: aviso de inscripción' end,
    (s->>'name')||case when v_need then ' pide su autorización para inscribirse. Revise sus datos y firme en Academia IDDI.' else ' se inscribió. No necesita su firma.' end, null);
  perform private.audit('academia_enroll','academia',v_id,jsonb_build_object('student',s->>'name'));
  return v_id;
exception when unique_violation then raise exception 'You are already enrolled in this term';
end $$;
create function public.ac_my() returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select jsonb_build_object('student',academia.st(m.id),'docs',academia.docs(m.id),
   'terms',coalesce((select jsonb_agg(to_jsonb(t) order by t.opens_on) from academia.terms t where t.national_id=academia.nat(academia.church(m.id)) and current_date between t.opens_on and t.closes_on and not exists (select 1 from academia.enrollments e where e.term_id=t.id and e.student_id=m.id)),'[]'),
   'enrollments',coalesce((select jsonb_agg(academia.row(e.id)||jsonb_build_object('starts_on',t.starts_on,'interview',t.interview,'interview_on',e.interview_on,'decision_note',case when e.status='no_aprobado' then e.decision_note end,
      'signer',(select jsonb_build_object('name',r.signer_name,'at',r.signed_at,'id',r.id,'folio',r.folio) from academia.records r where r.enrollment_id=e.id and r.kind='solicitud'),
      'texts',coalesce((select jsonb_agg(jsonb_build_object('kind',x.kind,'title',x.title,'body',x.body,'signed_at',r.signed_at,'record_id',r.id) order by x.kind desc) from academia.texts x left join academia.records r on r.enrollment_id=e.id and r.kind=x.kind where x.national_id=academia.nat(e.church_id) and x.active and x.kind<>'solicitud'),'[]'),
      'forms',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'title',f.title,'n',jsonb_array_length(f.questions),'answered',(select count(*) from jsonb_object_keys(coalesce(a.answers,'{}'))),'submitted_at',a.submitted_at) order by f.position,f.title) from academia.forms f left join academia.answers a on a.form_id=f.id and a.enrollment_id=e.id where f.national_id=academia.nat(e.church_id) and f.active),'[]')) order by e.created_at desc)
     from academia.enrollments e join academia.terms t on t.id=e.term_id where e.student_id=m.id),'[]'),
   'notices',coalesce((select jsonb_agg(to_jsonb(n) order by n.at desc) from (select id,title,body,at,read_at from academia.notices where student_id=m.id order by at desc limit 20) n),'[]'))
  from (select academia.me() id) m where m.id is not null $$;

create function public.ac_sign_text(p_enr uuid, p_kind text, p_sig jsonb) returns text language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare s jsonb;
begin
  if p_kind not in ('reglamento','correo') or not exists (select 1 from academia.enrollments where id=p_enr and student_id=academia.me()) then raise exception 'Not allowed'; end if;
  s := academia.st(academia.me()); return academia.write_record(p_enr,p_kind,s->>'name','Estudiante',p_sig);
end $$;
create function public.ac_form(p_enr uuid, p_form uuid) returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin
  if not exists (select 1 from academia.enrollments where id=p_enr and student_id=academia.me()) then raise exception 'Not allowed'; end if;
  return (select jsonb_build_object('id',f.id,'title',f.title,'intro',f.intro,'answers',coalesce(a.answers,'{}'),'submitted_at',a.submitted_at,
     'questions',(select jsonb_agg(jsonb_build_object('id',q->>'id','section',q->>'section','text',q->>'text','options',(select jsonb_agg(o->>'text') from jsonb_array_elements(q->'options') o)) order by n) from jsonb_array_elements(f.questions) with ordinality z(q,n)))
   from academia.forms f left join academia.answers a on a.form_id=f.id and a.enrollment_id=p_enr where f.id=p_form and f.active and f.national_id=(select academia.nat(church_id) from academia.enrollments where id=p_enr));
end $$;
create function public.ac_form_save(p_enr uuid, p_form uuid, p_answers jsonb, p_submit boolean) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare f academia.forms; v jsonb; v_pts numeric; v_max numeric;
begin
  if not exists (select 1 from academia.enrollments where id=p_enr and student_id=academia.me() and status='proceso') then raise exception 'Not allowed'; end if;
  select * into f from academia.forms where id=p_form and active and national_id=(select academia.nat(church_id) from academia.enrollments where id=p_enr); if not found then raise exception 'Not found'; end if;
  if exists (select 1 from academia.answers where enrollment_id=p_enr and form_id=p_form and submitted_at is not null) then raise exception 'You already sent this one'; end if;
  -- keep only answers that exist in the form
  select coalesce(jsonb_object_agg(q->>'id',p_answers->(q->>'id')),'{}') into v from jsonb_array_elements(f.questions) q
   where jsonb_typeof(p_answers->(q->>'id'))='number' and (p_answers->>(q->>'id')) ~ '^\d{1,2}$' and (p_answers->>(q->>'id'))::int < jsonb_array_length(q->'options');
  if p_submit and (select count(*) from jsonb_object_keys(v)) < jsonb_array_length(f.questions) then raise exception 'Answer every question'; end if;
  if p_submit then select sum((q->'options'->((v->>(q->>'id'))::int)->>'points')::numeric), sum((select max((o->>'points')::numeric) from jsonb_array_elements(q->'options') o)) into v_pts,v_max from jsonb_array_elements(f.questions) q; end if;
  insert into academia.answers(enrollment_id,form_id,answers,points,max_points,submitted_at) values (p_enr,p_form,v,v_pts,v_max,case when p_submit then now() end)
  on conflict (enrollment_id,form_id) do update set answers=excluded.answers,points=excluded.points,max_points=excluded.max_points,submitted_at=excluded.submitted_at,updated_at=now();
end $$;
create function public.ac_notices_read() returns void language sql security definer set search_path to 'public','pg_temp' as $$ update academia.notices set read_at=now() where student_id=academia.me() and read_at is null $$;

-- ---------- documents (called by the "drive" function, as the signed-in person) ----------
create function public.ac_file_begin(p_purpose text, p_person uuid, p_org uuid, p_name text, p_mime text, p_size bigint) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_s uuid := academia.me(); v_kind text := split_part(p_purpose,':',1); v_id uuid; s jsonb;
begin
  if v_s is null then raise exception 'Not allowed'; end if;
  if v_kind not in ('identificacion','nacimiento','bautismo','estudios','matrimonio') then raise exception 'Choose the kind of document'; end if;
  if p_mime not in ('application/pdf','image/jpeg','image/png') then raise exception 'Use a PDF, JPG or PNG file'; end if;
  if p_size > 10485760 or p_size < 100 then raise exception 'The file must be under 10 MB'; end if;
  if (select count(*) from academia.documents where student_id=v_s and created_at > now()-interval '1 day') >= 40 then raise exception 'Too many files today'; end if;
  if exists (select 1 from academia.documents where student_id=v_s and kind=v_kind and status='aprobado') then raise exception 'This document is already approved'; end if;
  s := academia.st(v_s);
  insert into academia.documents(student_id,kind,name,mime,size_bytes,statement,created_by) values (v_s,v_kind,left(regexp_replace(p_name,'[^[:alnum:]._ -]','_','g'),120),p_mime,p_size,p_purpose like '%:declaracion',auth.uid()) returning id into v_id;
  return jsonb_build_object('file_id',v_id,'folders',to_jsonb(private.org_path((s->>'church_id')::uuid)||array['Academia',(s->>'last_name')||', '||(s->>'first_name')||' · '||left(v_s::text,8)]));
end $$;
create function public.ac_file_finish(p_file uuid, p_drive_id text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare d academia.documents;
begin
  select * into d from academia.documents where id=p_file and status='subiendo' and created_by=auth.uid(); if not found then raise exception 'Not found'; end if;
  update academia.documents set status='reemplazado' where student_id=d.student_id and kind=d.kind and status in ('revision','rechazado');
  update academia.documents set status='revision',drive_file_id=p_drive_id where id=p_file;
end $$;
create function public.ac_file_open(p_file uuid) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare d academia.documents;
begin
  select * into d from academia.documents where id=p_file and drive_file_id is not null;
  if not found or not (d.student_id is not distinct from academia.me() or academia.level(academia.church(d.student_id)) is not null) then raise exception 'Not found'; end if;
  insert into academia.views(document_id,viewer) values (p_file,auth.jwt()->>'email');
  return jsonb_build_object('drive_id',d.drive_file_id,'name',d.name,'mime',d.mime);
end $$;

-- ---------- people in charge ----------
create function public.ac_list(p_term uuid) returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select coalesce(jsonb_agg(academia.row(e.id)||jsonb_build_object('level',academia.level(e.church_id)) order by e.created_at desc),'[]') from academia.enrollments e where (p_term is null or e.term_id=p_term) and academia.level(e.church_id) is not null $$;
create function public.ac_student(p_enr uuid) returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments; v_l text; v_top boolean; v_nat uuid;
begin
  select * into e from academia.enrollments where id=p_enr; v_l := academia.level(e.church_id); if e.id is null or v_l is null then raise exception 'Not found'; end if;
  v_top := v_l in ('zona','nacional'); v_nat := academia.nat(e.church_id);
  return academia.row(p_enr)||jsonb_build_object('level',v_l,'docs',academia.docs(e.student_id),'can_authorize',academia.can_authorize(p_enr),
    'solicitud',(select jsonb_build_object('title',title,'body',body) from academia.texts where national_id=v_nat and kind='solicitud' and active),
    'records',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'title',title,'folio',folio,'signer_name',signer_name,'signer_role',signer_role,'signed_at',signed_at) order by signed_at) from academia.records where enrollment_id=p_enr),'[]'),
    'interview_status',e.interview_status,'interview_on',e.interview_on,'decided_by',e.decided_by,'decided_at',e.decided_at,'decision_note',e.decision_note,
    'forms',coalesce((select jsonb_agg(jsonb_build_object('title',f.title,'submitted_at',a.submitted_at)||case when v_top then jsonb_build_object('points',a.points,'max',a.max_points) else '{}' end order by f.position) from academia.forms f left join academia.answers a on a.form_id=f.id and a.enrollment_id=p_enr where f.national_id=v_nat and (f.active or a.submitted_at is not null)),'[]'),
    'can_confirm',case when private.no_zone_officers(e.church_id) then v_l='nacional' else v_top end)
   ||case when v_top then jsonb_build_object('interview_note',e.interview_note,'interview_by',e.interview_by,'notes',coalesce((select jsonb_agg(jsonb_build_object('body',body,'by',by_name,'at',at) order by at desc) from academia.notes where student_id=e.student_id),'[]')) else '{}' end;
end $$;
create function public.ac_record(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
declare r academia.records; e academia.enrollments;
begin
  select * into r from academia.records where id=p_id; select * into e from academia.enrollments where id=r.enrollment_id;
  if r.id is null or not (e.student_id is not distinct from academia.me() or academia.level(e.church_id) is not null) then raise exception 'Not found'; end if;
  return to_jsonb(r)-'signer_user'-'signer_person';
end $$;
create function public.ac_authorize(p_enr uuid, p_ok boolean, p_reason text, p_sig jsonb) returns text language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments; v_role text; v_folio text;
begin
  select * into e from academia.enrollments where id=p_enr for update; if e.id is null or not academia.can_authorize(p_enr) then raise exception 'Not allowed'; end if;
  if not p_ok then
    if coalesce(btrim(p_reason),'')='' then raise exception 'Enter the reason'; end if;
    update academia.enrollments set auth_status='no_autorizado',auth_reason=btrim(p_reason) where id=p_enr;
    perform academia.tell(e.student_id,'Su inscripción no fue autorizada',btrim(p_reason)); perform private.audit('academia_not_authorized','academia',p_enr,jsonb_build_object('by',private.my_name(),'reason',p_reason)); return null;
  end if;
  select case p.title::text when 'encargado' then 'Encargado de la localidad' else 'Suplente del Encargado' end into v_role from public.positions p where p.person_id=private.my_person() and p.organization_id=e.church_id and p.end_date is null and p.title in ('encargado','suplente') order by p.title limit 1;
  v_folio := academia.write_record(p_enr,'solicitud',private.my_name(),coalesce(v_role,'Departamento Educativo'),p_sig);
  update academia.enrollments set auth_status='firmado',auth_reason=null where id=p_enr;
  perform academia.tell(e.student_id,'Su inscripción fue autorizada',private.my_name()||' firmó su solicitud ('||v_folio||').'); return v_folio;
end $$;
-- the national level confirms every document, one by one
create function public.ac_doc_review(p_doc uuid, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare d academia.documents;
begin
  select * into d from academia.documents where id=p_doc and status='revision' for update; if not found or academia.level(academia.church(d.student_id)) is distinct from 'nacional' then raise exception 'Not allowed'; end if;
  if d.student_id is not distinct from academia.me() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note),'')='' then raise exception 'Enter the reason'; end if;
  update academia.documents set status=case when p_ok then 'aprobado' else 'rechazado' end,note=nullif(btrim(p_note),''),reviewed_by=private.my_name(),reviewed_at=now() where id=p_doc;
  if not p_ok then perform academia.tell(d.student_id,'Un documento necesita corregirse',btrim(p_note)); end if;
  perform private.audit('academia_document','academia',p_doc,jsonb_build_object('ok',p_ok,'kind',d.kind));
end $$;
create function public.ac_docs_waiting() returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'name',d.name,'mime',d.mime,'statement',d.statement,'status',d.status,'at',d.created_at,'who',academia.st(d.student_id)->>'name','church',academia.st(d.student_id)->>'church') order by d.created_at),'[]')
  from academia.documents d where d.status='revision' and academia.level(academia.church(d.student_id))='nacional' $$;
create function public.ac_interview_save(p_enr uuid, p_on date, p_done boolean, p_note text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments;
begin
  select * into e from academia.enrollments where id=p_enr for update; if e.id is null or coalesce(academia.level(e.church_id),'') not in ('zona','nacional') or e.student_id is not distinct from academia.me() then raise exception 'Not allowed'; end if;
  update academia.enrollments set interview_on=p_on,interview_status=case when p_done then 'completada' else 'pendiente' end,interview_note=nullif(btrim(p_note),''),interview_by=private.my_name() where id=p_enr;
  if p_on is not null and p_on is distinct from e.interview_on and not p_done then perform academia.tell(e.student_id,'Entrevista programada',to_char(p_on,'DD/MM/YYYY')); end if;
end $$;
create function public.ac_decide(p_enr uuid, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments; v_l text;
begin
  select * into e from academia.enrollments where id=p_enr for update; v_l := academia.level(e.church_id);
  if e.id is null or coalesce(v_l,'') not in ('zona','nacional') or e.student_id is not distinct from academia.me() or e.status<>'proceso' then raise exception 'Not allowed'; end if;
  if p_ok and not (academia.steps(p_enr)->>'ready')::boolean then raise exception 'There are steps missing'; end if;
  if not p_ok and coalesce(btrim(p_note),'')='' then raise exception 'Enter the reason'; end if;
  update academia.enrollments set status=case when p_ok then 'inscrito' else 'no_aprobado' end,decided_at=now(),decided_by=private.my_name(),decision_note=nullif(btrim(p_note),'') where id=p_enr;
  perform academia.tell(e.student_id,case when p_ok then '¡Ya está inscrito!' else 'Su inscripción no fue aprobada' end,case when p_ok then 'Pronto recibirá su correo institucional.' else btrim(p_note) end);
  perform private.audit('academia_decide','academia',p_enr,jsonb_build_object('ok',p_ok));
end $$;
create function public.ac_note_add(p_enr uuid, p_body text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare e academia.enrollments;
begin select * into e from academia.enrollments where id=p_enr; if e.id is null or coalesce(academia.level(e.church_id),'') not in ('zona','nacional') then raise exception 'Not allowed'; end if;
  insert into academia.notes(student_id,body,by_name) values (e.student_id,btrim(p_body),private.my_name()); end $$;

-- IT Nacional: only name, church and the emails
create function public.ac_it_list() returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select coalesce(jsonb_agg(jsonb_build_object('student_id',x.id,'name',academia.st(x.id)->>'name','church',academia.st(x.id)->>'church','email',x.email,'institutional_email',x.institutional_email,'at',x.email_created_at,'by',x.email_created_by) order by x.institutional_email is not null, x.created_at),'[]')
  from academia.students x where exists (select 1 from academia.enrollments e where e.student_id=x.id and e.status='inscrito')
   and exists (select 1 from academia.jobs() j where j.org=academia.nat(academia.church(x.id)) and j.role in ('it','encargado_nacional','encargado','coordinador')) $$;
create function public.ac_it_done(p_student uuid, p_email text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v text := lower(btrim(p_email));
begin
  if not exists (select 1 from academia.jobs() j where j.org=academia.nat(academia.church(p_student)) and j.role in ('it','encargado_nacional')) or not exists (select 1 from academia.enrollments where student_id=p_student and status='inscrito') then raise exception 'Not allowed'; end if;
  if v !~ '^[^@\s]+@[^@\s]+$' or not exists (select 1 from public.allowed_domains where active and domain=split_part(v,'@',2)) then raise exception 'Use a church email'; end if;
  if exists (select 1 from public.app_admins where email=v) or exists (select 1 from public.people where lower(email)=v and id is distinct from (select person_id from academia.students where id=p_student)) then raise exception 'That email already belongs to another person'; end if;
  update academia.students set institutional_email=v,email_created_at=now(),email_created_by=private.my_name() where id=p_student;
  perform academia.tell(p_student,'Su correo institucional está listo',v); perform private.audit('academia_email','academia',p_student,jsonb_build_object('email',v));
exception when unique_violation then raise exception 'That email already belongs to another person';
end $$;

-- ---------- settings (national) ----------
create function public.ac_settings(p_nat uuid) returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin if not academia.runs(p_nat) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('terms',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('n',(select count(*) from academia.enrollments e where e.term_id=t.id)) order by t.opens_on desc) from academia.terms t where national_id=p_nat),'[]'),
   'texts',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'title',title,'body',body,'at',created_at)) from academia.texts where national_id=p_nat and active),'[]'),
   'forms',coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object('used',exists(select 1 from academia.answers a where a.form_id=f.id)) order by position,title) from academia.forms f where national_id=p_nat),'[]'),
   'staff',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',pe.first_name||' '||pe.last_name,'email',pe.email,'role',s.role,'org',o.name) order by s.role) from academia.staff s join public.people pe on pe.id=s.person_id join public.organizations o on o.id=s.organization_id where s.ended_at is null and academia.nat(o.id)=p_nat),'[]'),
   'zones',case when private.no_zone_officers(p_nat) then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.organizations where parent_id=p_nat and kind='zone' and active),'[]') end,
   'can_staff',exists (select 1 from academia.jobs() j where j.org=p_nat and j.role in ('encargado_nacional','encargado')));
end $$;
create function public.ac_term_save(p jsonb) returns uuid language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v uuid := nullif(p->>'id','')::uuid; n uuid := (p->>'national_id')::uuid;
begin if v is not null then select national_id into n from academia.terms where id=v; end if; if not coalesce(academia.runs(n),false) then raise exception 'Not allowed'; end if;
  if v is null then insert into academia.terms(national_id,name,opens_on,closes_on,starts_on,interview) values (n,btrim(p->>'name'),(p->>'opens_on')::date,(p->>'closes_on')::date,nullif(p->>'starts_on','')::date,coalesce((p->>'interview')::boolean,true)) returning id into v;
  else update academia.terms set name=btrim(p->>'name'),opens_on=(p->>'opens_on')::date,closes_on=(p->>'closes_on')::date,starts_on=nullif(p->>'starts_on','')::date,interview=coalesce((p->>'interview')::boolean,true) where id=v; end if;
  perform private.audit('academia_term','academia',v,p); return v;
exception when check_violation or not_null_violation then raise exception 'Check the dates'; end $$;
create function public.ac_text_save(p_nat uuid, p_kind text, p_title text, p_body text) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
begin if not academia.runs(p_nat) then raise exception 'Not allowed'; end if;
  update academia.texts set active=false where national_id=p_nat and kind=p_kind and active;
  insert into academia.texts(national_id,kind,title,body,created_by) values (p_nat,p_kind,btrim(p_title),btrim(p_body),private.my_name());
  perform private.audit('academia_text','academia',p_nat,jsonb_build_object('kind',p_kind)); end $$;
create function public.ac_form_put(p jsonb) returns uuid language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v uuid := nullif(p->>'id','')::uuid; n uuid := (p->>'national_id')::uuid; q jsonb := p->'questions'; f academia.forms;
begin
  if v is not null then select * into f from academia.forms where id=v; n := f.national_id; end if; if not coalesce(academia.runs(n),false) then raise exception 'Not allowed'; end if;
  if v is not null and exists (select 1 from academia.answers where form_id=v) then q := f.questions; end if;     -- once answered, the questions stay as they were
  if coalesce(btrim(p->>'title'),'')='' or jsonb_typeof(q) is distinct from 'array' or jsonb_array_length(q) not between 1 and 150 then raise exception 'Add at least one question'; end if;
  if exists (select 1 from jsonb_array_elements(q) x where coalesce(x->>'id','')='' or coalesce(btrim(x->>'text'),'')='' or jsonb_typeof(x->'options') is distinct from 'array' or jsonb_array_length(x->'options') not between 2 and 10
     or exists (select 1 from jsonb_array_elements(x->'options') o where coalesce(btrim(o->>'text'),'')='' or coalesce(o->>'points','') !~ '^\d{1,3}(\.\d{1,2})?$')) then raise exception 'Each question needs its text and two to ten answers'; end if;
  if v is null then insert into academia.forms(national_id,title,intro,questions,active,position) values (n,btrim(p->>'title'),nullif(btrim(p->>'intro'),''),q,coalesce((p->>'active')::boolean,false),coalesce((p->>'position')::int,1)) returning id into v;
  else update academia.forms set title=btrim(p->>'title'),intro=nullif(btrim(p->>'intro'),''),questions=q,active=coalesce((p->>'active')::boolean,false) where id=v; end if;
  return v;
end $$;
create function public.ac_people_find(p_nat uuid, p_q text) returns jsonb language plpgsql stable security definer set search_path to 'public','pg_temp' as $$
begin if not exists (select 1 from academia.jobs() j where j.org=p_nat and j.role in ('encargado_nacional','encargado')) or length(btrim(p_q))<3 then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(x) from (select jsonb_build_object('id',pe.id,'name',pe.first_name||' '||pe.last_name,'church',c.name,'email',pe.email) x from public.people pe join public.organizations c on c.id=pe.church_id
    where pe.status='active' and academia.nat(c.id)=p_nat and (pe.first_name||' '||pe.last_name) ilike '%'||replace(replace(btrim(p_q),'%',''),'_','')||'%' order by pe.last_name limit 15) y),'[]'); end $$;
create function public.ac_staff_add(p_person uuid, p_role text, p_org uuid) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare v_nat uuid := academia.nat(p_org); o public.organizations;
begin
  select * into o from public.organizations where id=p_org;
  if not exists (select 1 from academia.jobs() j where j.org=v_nat and (j.role='encargado_nacional' or (j.role='encargado' and p_role<>'encargado'))) then raise exception 'Not allowed'; end if;
  if (p_role in ('encargado','coordinador','it') and o.kind<>'national') or (p_role='zona' and o.kind<>'zone') or (p_role='maestro' and o.kind not in ('zone','national')) then raise exception 'Not allowed'; end if;
  if o.kind='zone' and private.no_zone_officers(p_org) then raise exception 'This country has no zone officers'; end if;
  if not exists (select 1 from public.people pe where pe.id=p_person and pe.status='active' and exists (select 1 from public.allowed_domains d where d.active and d.domain=split_part(lower(pe.email),'@',2))) then raise exception 'He needs a church email first'; end if;
  insert into academia.staff(person_id,organization_id,role,named_by) values (p_person,p_org,p_role,private.my_name());
  perform private.audit('academia_staff','person',p_person,jsonb_build_object('role',p_role,'org',o.name));
exception when unique_violation then raise exception 'already has that access'; end $$;
create function public.ac_staff_end(p_id uuid) returns void language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare s academia.staff;
begin select * into s from academia.staff where id=p_id and ended_at is null;
  if s.id is null or not exists (select 1 from academia.jobs() j where j.org=academia.nat(s.organization_id) and (j.role='encargado_nacional' or (j.role='encargado' and s.role<>'encargado'))) then raise exception 'Not allowed'; end if;
  update academia.staff set ended_at=now() where id=p_id; perform private.audit('academia_staff_end','person',s.person_id,jsonb_build_object('role',s.role)); end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure f, n.nspname s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='academia' or (n.nspname='public' and p.proname like 'ac\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f); if r.s='public' then execute format('grant execute on function %s to authenticated', r.f); end if; end loop; end $$;

