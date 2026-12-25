-- Soporte IT and the zone level per country. Run after all migrations on the local copy (see README). Ends in rollback.
\set ON_ERROR_STOP 1
begin;
grant all on all tables in schema public to anon, authenticated, service_role;
create function public.t_id(p text) returns uuid language sql security definer set search_path = public as $$ select id from organizations where name = p order by kind limit 1 $$;
create function public.t_q(p text) returns bigint language sql security definer set search_path = public as $$
  select case p when 'notices' then (select count(*) from notifications where title in ('Cargo nombrado','Persona agregada','Acceso dado'))
                when 'positions' then (select count(*) from positions where end_date is null) end $$;
grant execute on function public.t_id(text), public.t_q(text) to authenticated;
select id as usa from organizations where name = 'Administración Nacional Estados Unidos' \gset
select id as es from organizations where name = 'Administración Nacional El Salvador' \gset
select id as zsw from organizations where name = 'Zona Suroeste' \gset
select id as oak from organizations where name = 'Oakland' and kind = 'church' \gset
select id as lodi from organizations where name = 'Lodi' and kind = 'church' \gset
select id as oakjuv from organizations where parent_id = (select id from organizations where name = 'Oakland' and kind = 'church') and subtype = 'juvenil' \gset
select id as esz from organizations where name = 'Zona Centro' \gset
select id as soy from organizations where name = 'Soyapango' and kind = 'church' \gset
-- three IT people: national USA, zone Suroeste, local Oakland; and the El Salvador IT nacional
insert into people(id, church_id, first_name, last_name, email) values
 ('00000000-0000-0000-0000-0000000000a1', :'oak', 'Caleb', 'Nacional', 'it.nac@iddieua.org'),
 ('00000000-0000-0000-0000-0000000000a2', :'lodi', 'Zoe', 'Zona', 'it.zona@iddieua.org'),
 ('00000000-0000-0000-0000-0000000000a3', :'oak', 'Luis', 'Local', 'it.local@iddioakland.org'),
 ('00000000-0000-0000-0000-0000000000a4', :'soy', 'Nilson', 'ES', 'it.es@iddisv.org'),
 ('00000000-0000-0000-0000-0000000000a5', :'oak', 'Ana', 'Miembro', null);
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000b1','it.nac@iddieua.org'),('00000000-0000-0000-0000-0000000000b2','it.zona@iddieua.org'),
 ('00000000-0000-0000-0000-0000000000b3','it.local@iddioakland.org'),('00000000-0000-0000-0000-0000000000b4','it.es@iddisv.org');
update people set user_id = ('00000000-0000-0000-0000-0000000000b' || right(id::text, 1))::uuid where email is not null and user_id is null;
insert into app_access(person_id, app, organization_id, role) values
 ('00000000-0000-0000-0000-0000000000a1','secretaria', :'usa','it'), ('00000000-0000-0000-0000-0000000000a2','secretaria', :'zsw','it'),
 ('00000000-0000-0000-0000-0000000000a3','secretaria', :'oak','it'), ('00000000-0000-0000-0000-0000000000a4','secretaria', :'es','it');
set local role authenticated;

-- ===== IT nacional USA =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","email":"it.nac@iddieua.org"}', true);
select 'it nacional ctx' t, public.app_context() ->> 'it_kind' it_kind, public.app_context() ->> 'manages_access' manages, jsonb_array_length(public.app_context() -> 'admin_orgs') admin_orgs;
select 'org tree visible' t, count(*) > 50 from public.org_tree();
select public.it_person_add(jsonb_build_object('church_id', :'oak', 'first_name', 'Daniel', 'last_name', 'Pérez', 'email', 'encargado@iddioakland.org')) as dan \gset
select public.position_assign(jsonb_build_object('person_id', :'dan', 'organization_id', :'oak', 'title', 'encargado')) is not null as named_encargado;
select public.position_assign(jsonb_build_object('person_id', :'dan', 'organization_id', :'zsw', 'title', 'secretario')) is not null as named_zone_secretary;
select public.access_grant(:'dan', 'secretaria', :'oak', 'ayudante', null) is not null as gave_ayudante;
select public.access_grant('00000000-0000-0000-0000-0000000000a2', 'secretaria', :'lodi', 'it', null) is not null as gave_it_local;
select 'notices left' t, t_q('notices');
select 'access list' t, count(*) from public.access_list(:'usa');
do $$ begin perform public.position_assign(jsonb_build_object('person_id', '00000000-0000-0000-0000-0000000000a1', 'organization_id', t_id('Administración Nacional Estados Unidos'), 'title', 'encargado')); raise notice 'FAIL IT named a national officer'; exception when others then raise notice 'ok IT cannot name national officers: %', sqlerrm; end $$;
do $$ begin perform public.it_person_add(jsonb_build_object('church_id', t_id('Oakland'), 'first_name', 'X', 'last_name', 'Y', 'email', 'x@gmail.com')); raise notice 'FAIL gmail person'; exception when others then raise notice 'ok church email needed: %', sqlerrm; end $$;
do $$ begin perform public.position_assign(jsonb_build_object('person_id', '00000000-0000-0000-0000-0000000000a4', 'organization_id', t_id('Oakland'), 'title', 'secretario')); raise notice 'FAIL named someone outside its country'; exception when others then raise notice 'ok only people in its places: %', sqlerrm; end $$;
select 'members hidden' t, count(*) from people;
select 'positions hidden' t, count(*) from positions;
do $$ begin perform public.region_summary(t_id('Zona Suroeste')); raise notice 'FAIL IT read the zone summary'; exception when others then raise notice 'ok no records for IT: %', sqlerrm; end $$;
select 'congregacion admin' t, private.cg_is_admin();
select public.org_save(jsonb_build_object('parent_id', :'zsw', 'kind', 'church', 'name', 'Fresno')) is not null as added_church;

-- ===== IT de zona Suroeste =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","email":"it.zona@iddieua.org"}', true);
select public.it_person_add(jsonb_build_object('church_id', :'lodi', 'first_name', 'Ruth', 'last_name', 'Medina', 'email', 'ruth.medina@iddieua.org')) as ruth \gset
select public.position_assign(jsonb_build_object('person_id', :'ruth', 'organization_id', :'lodi', 'title', 'secretario')) is not null as zone_it_named_secretary;
do $$ begin perform public.access_grant('00000000-0000-0000-0000-0000000000a5', 'secretaria', t_id('Lodi'), 'it', null); raise notice 'FAIL zone IT gave IT'; exception when others then raise notice 'ok IT de zona cannot give IT: %', sqlerrm; end $$;
do $$ begin perform public.position_assign(jsonb_build_object('person_id', '00000000-0000-0000-0000-0000000000a2', 'organization_id', t_id('Zona Suroeste'), 'title', 'encargado')); raise notice 'FAIL zone IT named zone officer'; exception when others then raise notice 'ok IT de zona cannot name its own level: %', sqlerrm; end $$;

-- ===== IT local Oakland =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b3","email":"it.local@iddioakland.org"}', true);
select public.position_assign(jsonb_build_object('person_id', '00000000-0000-0000-0000-0000000000a3', 'organization_id', :'oakjuv', 'title', 'secretario')) is not null as local_it_named_society_secretary;
do $$ begin perform public.position_assign(jsonb_build_object('person_id', '00000000-0000-0000-0000-0000000000a3', 'organization_id', t_id('Oakland'), 'title', 'secretario')); raise notice 'FAIL local IT named church secretary'; exception when others then raise notice 'ok IT local only societies: %', sqlerrm; end $$;
do $$ begin perform public.access_grant('00000000-0000-0000-0000-0000000000a3', 'secretaria', t_id('Oakland'), 'ayudante', null); raise notice 'FAIL local IT gave church access'; exception when others then raise notice 'ok IT local gives no church access: %', sqlerrm; end $$;

-- ===== El Salvador: no zone level =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b4","email":"it.es@iddisv.org"}', true);
do $$ begin perform public.position_assign(jsonb_build_object('person_id', '00000000-0000-0000-0000-0000000000a4', 'organization_id', t_id('Zona Centro'), 'title', 'secretario')); raise notice 'FAIL zone position in El Salvador'; exception when others then raise notice 'ok no zone positions in El Salvador: %', sqlerrm; end $$;
do $$ begin perform public.access_grant('00000000-0000-0000-0000-0000000000a4', 'secretaria', t_id('Zona Centro'), 'it', null); raise notice 'FAIL IT de zona in El Salvador'; exception when others then raise notice 'ok no IT de zona in El Salvador: %', sqlerrm; end $$;
select public.access_grant('00000000-0000-0000-0000-0000000000a4', 'secretaria', :'soy', 'it', null) is not null as es_it_local_given;
reset role;
select 'ES zone steps go to national' t, private.zone_step_org(:'soy') = :'es' as national, private.zone_step_org(:'oak') = :'zsw' as usa_zone;
select 'positions now' t, t_q('positions');
rollback;
