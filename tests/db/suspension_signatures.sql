\set ON_ERROR_STOP 0
create or replace function pg_temp.err(q text) returns text language plpgsql as $f$ begin execute q; return 'NO ERROR'; exception when others then return sqlerrm; end $f$;
create or replace function pg_temp.act(n int) returns void language sql as $f$ select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a'||n,false), set_config('request.jwt.claims', json_build_object('email', (array['secsv@iddisv.org','obr@iddisv.org','encn@iddisv.org','secn@iddisv.org','secoak@iddioakland.org','zsw@iddioakland.org','dan@iddioakland.org','znw@iddieua.org','encus@iddioakland.org'])[n])::text, false) $f$;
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
 (5,:'oak','Sec','Oak','secoak@iddioakland.org'),(6,:'oak','Zeta','SW','zsw@iddioakland.org'),(7,:'oak','Dan','P','dan@iddioakland.org'),(8,:'oak','Secus','Nac','znw@iddieua.org'),(9,:'oak','Encus','Nac','encus@iddioakland.org')) v(i,c,f,l,e);
insert into positions(person_id,organization_id,title) values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','secretario'),('10000000-0000-0000-0000-000000000003',:'sv','encargado'),('10000000-0000-0000-0000-000000000004',:'sv','secretario'),('10000000-0000-0000-0000-000000000005',:'oak','secretario'),('10000000-0000-0000-0000-000000000006',:'zsw','secretario'),('10000000-0000-0000-0000-000000000008',:'us','secretario'),('10000000-0000-0000-0000-000000000009',:'us','encargado');
insert into auth.users(id,email) select ('00000000-0000-0000-0000-0000000000a'||i)::uuid, email from (select right(id::text,1) i, email from people where id::text like '10000000%') x;
set role authenticated;

select pg_temp.act(1) \gset
select obrero_save('10000000-0000-0000-0000-000000000002','ayuda','2020-01-01','');
select pg_temp.act(5) \gset
select obrero_save('10000000-0000-0000-0000-000000000007','diacono','2020-01-01','');
select pg_temp.act(4) \gset
select suspension_propose('10000000-0000-0000-0000-000000000002','r',null,null,'local_leaders','{"method":"typed","typed_name":"Sec Nac"}') sp \gset
select 'SV starts with one signature: '||status, jsonb_array_length(signatures), can_co_approve, can_end from suspensions_list(:'sv');
select suspension_end(:'sp','ok');
select pg_temp.act(6) \gset
select suspension_propose('10000000-0000-0000-0000-000000000007','r',null,null,'local_leaders','{"method":"typed","typed_name":"Zeta SW"}') su \gset
select 'zone cannot co-sign: '||pg_temp.err(format($$select suspension_decide('%s',true,null,'{}')$$,:'su'));
select pg_temp.act(4) \gset
select 'other country cannot: '||pg_temp.err(format($$select suspension_decide('%s',true,null,'{}')$$,:'su'));
select pg_temp.act(8) \gset
select 'sec sees sign', can_co_approve from suspensions_list(:'us');
select suspension_decide(:'su',true,null,'{"method":"typed","typed_name":"Secus Nac"}');
select 'after 1: '||status, can_co_approve from suspensions_list(:'us');
select 'same person twice: '||pg_temp.err(format($$select suspension_decide('%s',true,null,'{"method":"typed","typed_name":"Secus Nac"}')$$,:'su'));
select pg_temp.act(9) \gset
select suspension_decide(:'su',true,null,'{"method":"typed","typed_name":"Encus Nac"}');
select 'after 2: '||status, (select string_agg(x->>'role',', ') from jsonb_array_elements(signatures) x) from suspensions_list(:'us');
reset role;
select first_name, preaches, access_blocked_reason from people where id in ('10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000007');
select title, (select name from organizations where id=organization_id) from notifications where title ilike '%suspen%' or title ilike '%firma%' order by created_at;
