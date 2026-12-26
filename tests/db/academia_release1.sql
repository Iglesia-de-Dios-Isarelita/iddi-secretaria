-- Academia release 1. Run after all migrations on the local copy (see README). Ends in rollback.
\set ON_ERROR_STOP 1
begin;
create function pg_temp.be(u text, e text) returns void language sql as $$ select set_config('request.jwt.claims',json_build_object('sub',u,'email',e)::text,true), set_config('request.jwt.claim.sub',u,true), set_config('request.jwt.claim.email',e,true) $$;
create function pg_temp.no(label text, q text) returns void language plpgsql as $$ begin execute q; raise notice 'FAIL %', label; exception when others then raise notice 'ok % (%)', label, sqlerrm; end $$;
create function pg_temp.is(label text, a text, b text) returns void language plpgsql as $$ begin if a is not distinct from b then raise notice 'ok %', label; else raise notice 'FAIL % got % want %', label, a, b; end if; end $$;
grant execute on all functions in schema pg_temp to public;
create temp table v(k text primary key, x text); grant all on v to public;
insert into allowed_domains(domain) values ('iddieua.org'),('iddisv.org') on conflict do nothing;
insert into v select 'usa',id::text from organizations where kind='national' and country_code='USA';
insert into v select 'oak',id::text from organizations where name='Oakland' and kind='church'; insert into v select 'eve',id::text from organizations where name='Everett' and kind='church';
insert into v select 'zsw',id::text from organizations where name='Zona Suroeste'; insert into v select 'znw',id::text from organizations where name='Zona Noroeste';
\set P '00000000-0000-0000-0000-0000000000'
insert into people(id,church_id,first_name,last_name,email,personal_email) select (:'P'||k)::uuid,(select x from v where v.k=c)::uuid,f,'Prueba',e,pe from (values
 ('a1','oak','Encargado','enc@iddieua.org',null),('a2','oak','Secretario','sec@iddieua.org',null),('a3','oak','Zona','zona@iddieua.org',null),('a4','eve','OtraZona','zona2@iddieua.org',null),
 ('a5','oak','Coordinador','coor@iddieua.org',null),('a6','oak','Tecnico','it@iddieua.org',null),('a7','oak','Maestro','mae@iddieua.org',null),('a8','oak','Ayuda',null,'ayuda@gmail.com'),('a9','eve','Local','enc2@iddieua.org',null),('aa','oak','Nacional','nac@iddieua.org',null)) t(k,c,f,e,pe);
insert into obreros(person_id,rank) values ((:'P'||'a8')::uuid,'ayuda'),((:'P'||'a1')::uuid,'diacono'); 
insert into positions(person_id,organization_id,title) values ((:'P'||'a1')::uuid,(select x from v where k='oak')::uuid,'encargado'),((:'P'||'a2')::uuid,(select x from v where k='oak')::uuid,'secretario'),((:'P'||'a9')::uuid,(select x from v where k='eve')::uuid,'encargado'),((:'P'||'aa')::uuid,(select x from v where k='usa')::uuid,'encargado');
insert into academia.staff(person_id,organization_id,role) values ((:'P'||'a3')::uuid,(select x from v where k='zsw')::uuid,'zona'),((:'P'||'a4')::uuid,(select x from v where k='znw')::uuid,'zona'),((:'P'||'a5')::uuid,(select x from v where k='usa')::uuid,'coordinador'),((:'P'||'a6')::uuid,(select x from v where k='usa')::uuid,'it'),((:'P'||'a7')::uuid,(select x from v where k='zsw')::uuid,'maestro');
insert into auth.users(id,email) select replace(id::text,'-0000000000a','-0000000000b')::uuid,email from people where id::text like :'P'||'a%' and email is not null;
select pg_temp.no('closed: a stranger cannot make an account', $$insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000c1','extrano@gmail.com')$$);
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000b8','ayuda@gmail.com');
set local role authenticated;
select pg_temp.be('00000000-0000-0000-0000-0000000000b5','coor@iddieua.org');
insert into v select 'term',ac_term_save(jsonb_build_object('national_id',(select x from v where k='usa'),'name','2027','opens_on',current_date,'closes_on',current_date+30))::text;
insert into v select 'form',ac_form_put(jsonb_build_object('national_id',(select x from v where k='usa'),'title','Prueba','active',true,'questions','[{"id":"1","text":"¿A?","options":[{"text":"sí","points":5},{"text":"no","points":0}]},{"id":"2","text":"¿B?","options":[{"text":"x","points":0},{"text":"y","points":5}]}]'::jsonb))::text;
select ac_text_save((select x from v where k='usa')::uuid,'reglamento','Reglamento','Texto de prueba suficientemente largo.');
select pg_temp.no('coordinator cannot name staff', $$select ac_staff_add('00000000-0000-0000-0000-0000000000a2','it',(select x from v where k='usa')::uuid)$$);
reset role; insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000c1','extrano@gmail.com'); set local role authenticated;
-- the stranger: nothing of the other apps
select pg_temp.be('00000000-0000-0000-0000-0000000000c1','extrano@gmail.com');
do $$ declare r record; n int; begin
  for r in select c.relname from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r' and has_table_privilege('authenticated',c.oid,'select') loop
    begin execute format('select count(*) from public.%I',r.relname) into n; if n>0 then raise notice 'FAIL stranger reads % rows of %',n,r.relname; end if; exception when others then null; end; end loop; raise notice 'ok stranger read every table: done'; end $$;
select pg_temp.no('stranger: academia tables', 'select * from academia.students');
select pg_temp.no('stranger: internal function', 'select academia.steps(gen_random_uuid())');
select pg_temp.no('stranger: feedback inbox', $$select 1/(select count(*) from feedback_inbox())$$);
select pg_temp.no('stranger: obrero library', $$select 1/(select count(*) from obrero_library(null,null))$$);
select pg_temp.no('stranger: calendar', $$select 1/(select count(*) from calendar_mine('preaching'))$$);
select pg_temp.no('stranger: holiday request', $$select holiday_request('{}')$$);
select pg_temp.is('stranger: no jobs, no student', (ac_context()->>'jobs')||coalesce(ac_context()->>'student','-'),'[]-');
select pg_temp.is('stranger: empty list', ac_list(null)::text,'[]');
select pg_temp.no('stranger: settings', $$select ac_settings((select x from v where k='usa')::uuid)$$);
-- he becomes an Iniciado
select pg_temp.no('cannot enroll without a profile', $$select ac_enroll((select x from v where k='term')::uuid)$$);
select ac_profile_save(jsonb_build_object('first_name','Nuevo','last_name','Hermano','church_id',(select x from v where k='oak'),'phone','1','birth_date','1990-01-01','address','x','country_origin','México','civil_status','casado','jerarquia','ministro'));
insert into v select 'e1',ac_enroll((select x from v where k='term')::uuid)::text;
select pg_temp.is('new people are Iniciados whatever they send', ac_my()->'enrollments'->0->>'jerarquia','iniciado');
select pg_temp.is('married: five documents', jsonb_array_length(ac_my()->'docs')::text,'5');
select pg_temp.is('answer key is hidden', (ac_form((select x from v where k='e1')::uuid,(select x from v where k='form')::uuid)::text ~ 'points')::text,'false');
select pg_temp.no('cannot send half a form', $$select ac_form_save((select x from v where k='e1')::uuid,(select x from v where k='form')::uuid,'{"1":0}',true)$$);
select ac_form_save((select x from v where k='e1')::uuid,(select x from v where k='form')::uuid,'{"1":0,"2":0,"zz":3}',true);
select pg_temp.no('cannot send twice', $$select ac_form_save((select x from v where k='e1')::uuid,(select x from v where k='form')::uuid,'{"1":0,"2":1}',true)$$);
select pg_temp.no('student cannot authorize himself', $$select ac_authorize((select x from v where k='e1')::uuid,true,null,'{"method":"drawn","picture":"data:image/jpeg;base64,AAAA"}')$$);
select pg_temp.no('html disguised as a photo', $$select ac_file_begin('bautismo',null,null,'foto.jpg','text/html',500)$$);
select pg_temp.no('svg', $$select ac_file_begin('bautismo',null,null,'foto.svg','image/svg+xml',500)$$);
do $$ declare k text; j jsonb; begin foreach k in array array['identificacion','nacimiento','bautismo','estudios:declaracion','matrimonio'] loop j := ac_file_begin(k,null,null,'d.pdf','application/pdf',5000); perform ac_file_finish((j->>'file_id')::uuid,'drive-'||k); end loop; end $$;
insert into v select 'd1',ac_my()->'docs'->0->>'id';
select ac_sign_text((select x from v where k='e1')::uuid,'reglamento','{"method":"typed","typed_name":"Nuevo Hermano","picture":"data:image/jpeg;base64,AAAA"}');
-- the Ayuda claims his record with his contact email
select pg_temp.be('00000000-0000-0000-0000-0000000000b8','ayuda@gmail.com');
select pg_temp.is('Ayuda gets his record from Secretaría', ac_context()->'student'->>'jerarquia','ayuda');
select pg_temp.is('cannot see another student', ac_list(null)::text,'[]');
select pg_temp.no('cannot open another student''s document', $$select ac_file_open((select x from v where k='d1')::uuid)$$);
select pg_temp.no('contact email does not open Congregación', $$select cg_me()$$);
-- other people
select pg_temp.be('00000000-0000-0000-0000-0000000000b9','enc2@iddieua.org'); select pg_temp.is('Encargado of another church sees nothing', ac_list(null)::text,'[]');
select pg_temp.no('Encargado of another church cannot sign', $$select ac_authorize((select x from v where k='e1')::uuid,true,null,'{"method":"drawn","picture":"data:image/jpeg;base64,AAAA"}')$$);
select pg_temp.be('00000000-0000-0000-0000-0000000000b4','zona2@iddieua.org'); select pg_temp.is('another zone sees nothing', ac_list(null)::text,'[]');
select pg_temp.be('00000000-0000-0000-0000-0000000000b7','mae@iddieua.org'); select pg_temp.is('teacher sees no enrollments', ac_list(null)::text,'[]');
select pg_temp.no('teacher cannot open documents', $$select ac_file_open((select x from v where k='d1')::uuid)$$);
select pg_temp.be('00000000-0000-0000-0000-0000000000b6','it@iddieua.org'); select pg_temp.no('IT cannot see the student', $$select ac_student((select x from v where k='e1')::uuid)$$);
select pg_temp.is('IT list empty until enrolled', ac_it_list()::text,'[]');
select pg_temp.be('00000000-0000-0000-0000-0000000000b2','sec@iddieua.org'); select pg_temp.is('Secretario local sees his student', jsonb_array_length(ac_list(null))::text,'1');
select pg_temp.is('local sees no scores or interview notes', (ac_student((select x from v where k='e1')::uuid)::text ~ '"points"|interview_note|"notes"')::text,'false');
select pg_temp.no('Secretario cannot sign for the Encargado', $$select ac_authorize((select x from v where k='e1')::uuid,true,null,'{"method":"drawn","picture":"data:image/jpeg;base64,AAAA"}')$$);
select pg_temp.no('local cannot approve documents', $$select ac_doc_review((select x from v where k='d1')::uuid,true,null)$$);
select pg_temp.be('00000000-0000-0000-0000-0000000000b1','enc@iddieua.org');
select pg_temp.no('a refusal needs a reason', $$select ac_authorize((select x from v where k='e1')::uuid,false,'',null)$$);
select pg_temp.no('no picture, no signature', $$select ac_authorize((select x from v where k='e1')::uuid,true,null,'{"method":"drawn","picture":"javascript:1"}')$$);
select pg_temp.is('Encargado signs: folio', (ac_authorize((select x from v where k='e1')::uuid,true,null,'{"method":"drawn","picture":"data:image/jpeg;base64,AAAA"}') ~ '^SOL-USA-\d{4}-0001$')::text,'true');
select pg_temp.no('cannot sign twice', $$select ac_authorize((select x from v where k='e1')::uuid,true,null,'{"method":"drawn","picture":"data:image/jpeg;base64,AAAA"}')$$);
select pg_temp.is('record keeps who signed', (select ac_record((x->>'id')::uuid)->>'signer_name' from jsonb_array_elements(ac_student((select x from v where k='e1')::uuid)->'records') x where x->>'kind'='solicitud'),'Encargado Prueba');
select pg_temp.be('00000000-0000-0000-0000-0000000000b3','zona@iddieua.org'); select pg_temp.no('zone cannot confirm documents', $$select ac_doc_review((select x from v where k='d1')::uuid,true,null)$$);
select pg_temp.is('zone sees the score', ac_student((select x from v where k='e1')::uuid)->'forms'->0->>'points','5');
select pg_temp.is('zone has no documents to confirm', ac_docs_waiting()::text,'[]');
select ac_interview_save((select x from v where k='e1')::uuid,current_date,true,'Nota privada');
select pg_temp.no('cannot confirm with documents waiting', $$select ac_decide((select x from v where k='e1')::uuid,true,null)$$);
select pg_temp.be('00000000-0000-0000-0000-0000000000b5','coor@iddieua.org');
select pg_temp.is('coordinator sees five documents waiting', jsonb_array_length(ac_docs_waiting())::text,'5');
do $$ declare d jsonb; begin for d in select x from jsonb_array_elements(ac_student((select x from v where k='e1')::uuid)->'docs') x loop perform ac_doc_review((d->>'id')::uuid,true,null); end loop; end $$;
select pg_temp.be('00000000-0000-0000-0000-0000000000b3','zona@iddieua.org'); select ac_decide((select x from v where k='e1')::uuid,true,null);
select pg_temp.be('00000000-0000-0000-0000-0000000000c1','extrano@gmail.com'); select pg_temp.is('student: seven steps done', ac_my()->'enrollments'->0->'steps'->>'done','7');
select pg_temp.is('student never sees the interview note', (ac_my()::text ~ 'Nota privada')::text,'false');
select pg_temp.be('00000000-0000-0000-0000-0000000000b6','it@iddieua.org'); insert into v select 's1',ac_it_list()->0->>'student_id';
select pg_temp.is('IT sees one waiting', jsonb_array_length(ac_it_list())::text,'1');
select pg_temp.no('IT cannot give away an officer''s email', $$select ac_it_done((select x from v where k='s1')::uuid,'enc@iddieua.org')$$);
select pg_temp.no('IT needs a church email', $$select ac_it_done((select x from v where k='s1')::uuid,'x@gmail.com')$$);
select ac_it_done((select x from v where k='s1')::uuid,'nuevo.hermano@iddieua.org');
reset role;
select pg_temp.no('a signed record cannot be changed', 'update academia.records set signer_name=''x''');
select pg_temp.no('a signed record cannot be deleted', 'delete from academia.records');
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000c2','nuevo.hermano@iddieua.org');
set local role authenticated; select pg_temp.be('00000000-0000-0000-0000-0000000000c2','nuevo.hermano@iddieua.org');
select pg_temp.is('institutional email opens the same student', ac_context()->'student'->>'name','Nuevo Hermano');
select pg_temp.is('and gives no job', ac_context()->>'jobs','[]');
rollback;
