-- Pending jerarquía and dates. Run after all migrations on the local copy (see README). Ends in rollback.
\set ON_ERROR_STOP 1
begin;
grant all on all tables in schema public to authenticated;
select id as oak from organizations where name='Oakland' and kind='church' \gset
select id as eve from organizations where name='Everett' and kind='church' \gset
select id as zsw from organizations where name='Zona Suroeste' \gset
insert into allowed_domains(domain) values ('iddieua.org') on conflict do nothing;
insert into people(id,church_id,first_name,last_name,email,rank_pending) values
 ('00000000-0000-0000-0000-0000000000a1',:'oak','Sec','Local','sec@iddieua.org',false),
 ('00000000-0000-0000-0000-0000000000a2',:'oak','Sin','Jerarquia',null,true),
 ('00000000-0000-0000-0000-0000000000a3',:'oak','Sin','Fecha',null,false),
 ('00000000-0000-0000-0000-0000000000a4',:'eve','Otra','Zona',null,true),
 ('00000000-0000-0000-0000-0000000000a5',:'oak','Zona','Sec','zona@iddieua.org',false);
update people set personal_email='x@gmail.com' where id='00000000-0000-0000-0000-0000000000a2';
insert into obreros(person_id,rank,since) values ('00000000-0000-0000-0000-0000000000a3','ayuda',null);
insert into obrero_ranks(person_id,rank,from_date) values ('00000000-0000-0000-0000-0000000000a3','ayuda',null);
insert into positions(person_id,organization_id,title) values ('00000000-0000-0000-0000-0000000000a1',:'oak','secretario'),('00000000-0000-0000-0000-0000000000a5',:'zsw','secretario');
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000b1','sec@iddieua.org'),('00000000-0000-0000-0000-0000000000b5','zona@iddieua.org');
update people set user_id='00000000-0000-0000-0000-0000000000b1' where email='sec@iddieua.org';
update people set user_id='00000000-0000-0000-0000-0000000000b5' where email='zona@iddieua.org';
do $$ begin insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000b9','x@gmail.com'); raise notice 'FAIL a contact email opened an account';
exception when others then raise notice 'ok contact email cannot sign in: %', sqlerrm; end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000b5","email":"zona@iddieua.org"}',true) \g /dev/null
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b5',true) \g /dev/null
select 'zone sees (want 2)', count(*), bool_and(can_edit) from obrero_pending(:'zsw');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000b1","email":"sec@iddieua.org"}',true) \g /dev/null
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true) \g /dev/null
select name,need from obrero_pending(:'oak');
do $$ begin perform obrero_save('00000000-0000-0000-0000-0000000000a4','laico',null,null); raise notice 'FAIL other church'; exception when others then raise notice 'ok other church: %', sqlerrm; end $$;
do $$ begin perform obrero_since_set('00000000-0000-0000-0000-0000000000a3',current_date+1); raise notice 'FAIL future date'; exception when others then raise notice 'ok future date: %', sqlerrm; end $$;
select obrero_save('00000000-0000-0000-0000-0000000000a2','laico',null,null) \g /dev/null
select 'date still empty (want 2 since)', count(*) filter (where need='since') from obrero_pending(:'oak');
select obrero_since_set('00000000-0000-0000-0000-0000000000a3','2020-01-02') \g /dev/null
select obrero_since_set('00000000-0000-0000-0000-0000000000a2','2021-01-02') \g /dev/null
do $$ begin perform obrero_since_set('00000000-0000-0000-0000-0000000000a3','2019-01-02'); raise notice 'FAIL rewrite'; exception when others then raise notice 'ok no rewrite: %', sqlerrm; end $$;
select 'none left (want 0)', count(*) from obrero_pending(:'oak');
reset role;
select 'ranks dated', person_id, from_date from obrero_ranks;
rollback;
