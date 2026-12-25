\set ON_ERROR_STOP 0
create or replace function pg_temp.err(q text) returns text language plpgsql as $f$ begin execute q; return 'NO ERROR'; exception when others then return sqlerrm; end $f$;
create or replace function pg_temp.act(n int) returns void language sql as $f$ select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a'||n,false), set_config('request.jwt.claims', json_build_object('email', (array['secsv@iddisv.org','obr@iddisv.org','encn@iddisv.org','secn@iddisv.org','secoak@iddioakland.org','zsw@iddioakland.org','dan@iddioakland.org','znw@iddieua.org'])[n])::text, false) $f$;
grant usage on schema pg_temp to authenticated;
select id sv from organizations where kind='national' and name ilike '%Salvador%' \gset
select id us from organizations where kind='national' and name ilike '%Unidos%' \gset
select id zsv from organizations where kind='zone' and parent_id=:'sv' order by name limit 1 \gset
select id zsv2 from organizations where kind='zone' and parent_id=:'sv' order by name desc limit 1 \gset
select id zsw from organizations where name='Zona Suroeste' \gset
select id znw from organizations where name='Zona Noroeste' \gset
select id oak from organizations where name ilike 'Oakland%' and kind='church' \gset
insert into organizations(id,kind,name,parent_id) values ('20000000-0000-0000-0000-000000000001','church','SV Uno',:'zsv'),('20000000-0000-0000-0000-000000000002','church','SV Dos',:'zsv2'),('20000000-0000-0000-0000-000000000003','church','NW Uno',:'znw');
insert into people(id,church_id,first_name,last_name,email) select ('10000000-0000-0000-0000-00000000000'||i)::uuid, c::uuid, f, l, e from (values
 (1,'20000000-0000-0000-0000-000000000001','Sec','SV','secsv@iddisv.org'),(2,'20000000-0000-0000-0000-000000000001','Obr','SV','obr@iddisv.org'),(3,'20000000-0000-0000-0000-000000000001','Enc','Nac','encn@iddisv.org'),(4,'20000000-0000-0000-0000-000000000001','Sec','Nac','secn@iddisv.org'),
 (5,:'oak','Sec','Oak','secoak@iddioakland.org'),(6,:'oak','Zeta','SW','zsw@iddioakland.org'),(7,:'oak','Dan','P','dan@iddioakland.org'),(8,'20000000-0000-0000-0000-000000000003','Zeta','NW','znw@iddieua.org')) v(i,c,f,l,e);
insert into positions(person_id,organization_id,title) values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','secretario'),('10000000-0000-0000-0000-000000000003',:'sv','encargado'),('10000000-0000-0000-0000-000000000004',:'sv','secretario'),('10000000-0000-0000-0000-000000000005',:'oak','secretario'),('10000000-0000-0000-0000-000000000006',:'zsw','secretario'),('10000000-0000-0000-0000-000000000008',:'znw','secretario');
insert into auth.users(id,email) select ('00000000-0000-0000-0000-0000000000a'||i)::uuid, email from (select right(id::text,1) i, email from people where id::text like '10000000%') x;
set role authenticated;
select pg_temp.act(1) \gset
select obrero_save('10000000-0000-0000-0000-000000000002','ayuda','2020-01-01','');
select promotion_request('10000000-0000-0000-0000-000000000002','x') pr \gset
select pg_temp.act(3) \gset
select 'zone position refused: '||pg_temp.err(format($$select position_assign(jsonb_build_object('person_id','10000000-0000-0000-0000-000000000003','organization_id','%s','title','secretario'))$$,:'zsv'));
select 'zone exam refused: '||pg_temp.err(format($$select exam_save(jsonb_build_object('organization_id','%s','rank','diacono','title','Zona','questions','[{"text":"aa","points":5}]'::jsonb))$$,:'zsv'));
select 'nat cannot request: '||pg_temp.err($$select promotion_request('10000000-0000-0000-0000-000000000002','x')$$);
select exam_save(jsonb_build_object('organization_id',:'sv','rank','diacono','title','Nac','questions','[{"text":"aa","points":5}]'::jsonb)) ex \gset
select promotion_step(:'pr','review',null,'ok',null); select promotion_step(:'pr','visit',current_date,null,null);
select 'before test: '||pg_temp.err(format($$select promotion_sign('%s','{"method":"typed","typed_name":"Enc Nac"}')$$,:'pr'));
select promotion_grade(:'pr',:'ex','[5]',null)->>'passed' passed;
select promotion_get(:'pr')->>'step_level' lvl, promotion_get(:'pr')->>'can_act' act;
select 'SV one national signature approves', promotion_sign(:'pr','{"method":"typed","typed_name":"Enc Nac"}');
select promotion_get(:'pr')->'signatures'->0->>'role' role, promotion_get(:'pr')->'certificate'->>'place' place;
select suspension_propose('10000000-0000-0000-0000-000000000002','r',null,null,'local_leaders','{"method":"typed","typed_name":"Enc Nac"}') sp \gset
select 'same officer cosign: '||pg_temp.err(format($$select suspension_decide('%s',true,null,'{"method":"typed","typed_name":"Enc Nac"}')$$,:'sp'));
select pg_temp.act(4) \gset
select 'other officer cosign: '||pg_temp.err(format($$select suspension_decide('%s',true,null,'{"method":"typed","typed_name":"Sec Nac"}')$$,:'sp'));
select status from suspensions_list(:'sv');
select suspension_end(:'sp','ok');
reset role;
select 'SV-SV', (select string_agg(e->>'level',',') from jsonb_array_elements(private.move_steps('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',true)) e);
select 'SV-US', (select string_agg(e->>'level',',') from jsonb_array_elements(private.move_steps('20000000-0000-0000-0000-000000000001',:'oak',true)) e);
select 'US-SV', (select string_agg(e->>'level',',') from jsonb_array_elements(private.move_steps(:'oak','20000000-0000-0000-0000-000000000001',true)) e);
select 'US zones', (select string_agg(e->>'level',',') from jsonb_array_elements(private.move_steps(:'oak','20000000-0000-0000-0000-000000000003',true)) e);
set role authenticated;
-- Pedir a Obrero, USA
select pg_temp.act(5) \gset
select obrero_save('10000000-0000-0000-0000-000000000007','diacono','2020-01-01','');
select preacher_request_create(jsonb_build_object('church_id',:'oak','service_date',current_date+7,'min_rank','ayuda','note','Tema: fe')) rq \gset
select 'dup: '||pg_temp.err(format($$select preacher_request_create(jsonb_build_object('church_id','%s','service_date',current_date+7))$$,:'oak'));
select 'local assigns: '||pg_temp.err(format($$select preacher_request_assign('%s','10000000-0000-0000-0000-000000000007')$$,:'rq'));
select status, approver, can_decide, can_cancel from preacher_requests_list(:'oak');
select pg_temp.act(8) \gset
select 'other zone assigns: '||pg_temp.err(format($$select preacher_request_assign('%s','10000000-0000-0000-0000-000000000007')$$,:'rq'));
select pg_temp.act(6) \gset
select name,rank,near,busy,away from preacher_request_candidates(:'rq');
select preacher_request_assign(:'rq','10000000-0000-0000-0000-000000000007');
select pg_temp.act(7) \gset
select 'obrero sees', status, church from my_preaching();
select preaching_answer((select id from my_preaching() where status='pendiente'),false,'trabajo');
select pg_temp.act(6) \gset
select 'after no', status, preacher, answer_note, can_decide from preacher_requests_list(:'zsw');
select preacher_request_assign(:'rq','10000000-0000-0000-0000-000000000002');
select pg_temp.act(2) \gset
select preaching_answer((select id from my_preaching() where status='pendiente'),true,null);
select pg_temp.act(5) \gset
select 'after yes', status, preacher, preacher_church from preacher_requests_list(:'oak');
select preacher_request_cancel(:'rq','cambio');
select 'cancelled', status from preacher_requests_list(:'oak');
-- SV request goes to national
select pg_temp.act(1) \gset
select preacher_request_create(jsonb_build_object('church_id','20000000-0000-0000-0000-000000000001','service_date',current_date+9)) r2 \gset
select approver from preacher_requests_list('20000000-0000-0000-0000-000000000001');
select pg_temp.act(4) \gset
select preacher_request_reject(:'r2','no hay'); select 'rejected', status, decision_note from preacher_requests_list(:'sv');
select jsonb_array_length(app_context()->'no_zone_officers') nz;
reset role;
select status, cancel_reason from preaching_assignments order by created_at;
select title, (select name from organizations where id=organization_id) from notifications where link like '%pedir%' order by created_at;
