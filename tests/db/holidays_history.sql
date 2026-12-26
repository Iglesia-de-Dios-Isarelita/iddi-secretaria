-- Fiestas (holiday board for Pedir a Obrero) and Historia de la iglesia. Run after all migrations on the local copy. Ends in rollback.
\set ON_ERROR_STOP 1
begin;
grant all on all tables in schema public to anon, authenticated, service_role;
create function public.t_id(p text) returns uuid language sql security definer set search_path = public as $$ select id from organizations where name = p order by kind limit 1 $$;
grant execute on function public.t_id(text) to authenticated;
select id as usa from organizations where name = 'Administración Nacional Estados Unidos' \gset
select id as zsw from organizations where name = 'Zona Suroeste' \gset
select id as oak from organizations where name = 'Oakland' and kind = 'church' \gset
select id as lodi from organizations where name = 'Lodi' and kind = 'church' \gset
select id as soy from organizations where name = 'Soyapango' and kind = 'church' \gset
insert into people(id, church_id, first_name, last_name, email, preaches, baptism_date) values
 ('00000000-0000-0000-0000-0000000000c1', :'oak', 'Nora', 'Nacional', 'nac@iddieua.org', false, null),
 ('00000000-0000-0000-0000-0000000000c2', :'oak', 'Omar', 'Oakland', 'enc@iddioakland.org', false, '2019-05-04'),
 ('00000000-0000-0000-0000-0000000000c3', :'lodi', 'Zac', 'Zona', 'zona@iddieua.org', false, null),
 ('00000000-0000-0000-0000-0000000000c4', :'lodi', 'Mateo', 'Ministro', null, true, '2001-03-03'),
 ('00000000-0000-0000-0000-0000000000c5', :'oak', 'Samuel', 'Diacono', null, true, null),
 ('00000000-0000-0000-0000-0000000000c6', :'soy', 'Elias', 'Salvador', null, true, null);
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000d1','nac@iddieua.org'),('00000000-0000-0000-0000-0000000000d2','enc@iddioakland.org'),('00000000-0000-0000-0000-0000000000d3','zona@iddieua.org');
update people set user_id = ('00000000-0000-0000-0000-0000000000d' || right(id::text, 1))::uuid where id in ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000c3');
insert into positions(person_id, organization_id, title, start_date) values
 ('00000000-0000-0000-0000-0000000000c1', :'usa', 'encargado', '2020-01-01'),
 ('00000000-0000-0000-0000-0000000000c2', :'oak', 'encargado', '2015-02-01'),
 ('00000000-0000-0000-0000-0000000000c3', :'zsw', 'encargado', '2018-01-01');
insert into obreros(person_id, rank, status) values ('00000000-0000-0000-0000-0000000000c4','ministro','active'),('00000000-0000-0000-0000-0000000000c5','diacono','active'),('00000000-0000-0000-0000-0000000000c6','ministro','active');
set local role authenticated;

-- national sets two holidays: one in 60 days (board open), one in 200 days (not open yet)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","email":"nac@iddieua.org"}', true);
select public.holiday_save(jsonb_build_object('organization_id', :'usa', 'name', 'Pascua', 'start_date', current_date + 60, 'end_date', current_date + 66)) as ha \gset
select public.holiday_save(jsonb_build_object('organization_id', :'usa', 'name', 'Pentecostés', 'start_date', current_date + 200, 'end_date', current_date + 201)) as hb \gset
do $$ begin perform public.holiday_save(jsonb_build_object('organization_id', t_id('Administración Nacional Estados Unidos'), 'name', 'Cabañas', 'start_date', current_date, 'end_date', current_date + 40)); raise notice 'FAIL long holiday'; exception when others then raise notice 'ok at most three weeks: %', sqlerrm; end $$;
select 'national sees B board early' t, count(*) from public.holiday_board(:'hb', :'usa');

-- Oakland's Encargado: sees both holidays, only A is open; board shows USA obreros only (not El Salvador's)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","email":"enc@iddioakland.org"}', true);
select 'holidays' t, name, is_open, can_edit from public.holidays_list(:'oak');
select 'board A' t, name, near, free_days, jsonb_array_length(days) from public.holiday_board(:'ha', :'oak');
do $$ begin perform public.holiday_board((select id from holiday_seasons where name = 'Pentecostés'), t_id('Oakland')); raise notice 'FAIL B open'; exception when others then raise notice 'ok board opens later: %', sqlerrm; end $$;
do $$ begin perform public.holiday_save(jsonb_build_object('organization_id', t_id('Administración Nacional Estados Unidos'), 'name', 'X', 'start_date', current_date, 'end_date', current_date)); raise notice 'FAIL church set a holiday'; exception when others then raise notice 'ok only national sets holidays: %', sqlerrm; end $$;
select public.holiday_request(jsonb_build_object('holiday_id', :'ha', 'church_id', :'oak', 'service_date', current_date + 61, 'preferred_person', '00000000-0000-0000-0000-0000000000c4')) as req \gset
reset role; select 'request note' t, note, service_type, holiday_id is not null from preacher_requests where id = :'req'; set local role authenticated;
select set_config('t.req', :'req', true), set_config('t.ha', :'ha', true);
do $$ begin perform public.holiday_request(jsonb_build_object('holiday_id', current_setting('t.ha'), 'church_id', t_id('Oakland'), 'service_date', current_date + 90)); raise notice 'FAIL day outside'; exception when others then raise notice 'ok only holiday days: %', sqlerrm; end $$;

-- the zone books Mateo; the board then shows him taken that day (and where, to the zone and to Oakland)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d3","email":"zona@iddieua.org"}', true);
select public.preacher_request_assign(:'req', '00000000-0000-0000-0000-0000000000c4');
select 'after booking' t, name, free_days, (select d ->> 'state' || ':' || coalesce(d ->> 'at', '-') from jsonb_array_elements(days) d where (d ->> 'day')::date = current_date + 61) from public.holiday_board(:'ha', :'zsw') where name like 'Mateo%';
select 'counts' t, asked, booked from public.holidays_list(:'zsw') where name = 'Pascua';
do $$ begin perform public.preacher_request_assign(public.holiday_request(jsonb_build_object('holiday_id', current_setting('t.ha'), 'church_id', t_id('Lodi'), 'service_date', current_date + 61)), '00000000-0000-0000-0000-0000000000c4'); raise notice 'FAIL double'; exception when others then raise notice 'ok no double booking: %', sqlerrm; end $$;

-- Historia: Oakland adds an event; timeline has it plus the Encargado and the baptism years
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","email":"enc@iddioakland.org"}', true);
select public.church_event_save(jsonb_build_object('church_id', :'oak', 'event_date', '1985-06-01', 'date_precision', 'year', 'kind', 'fundacion', 'title', 'Fundación de la iglesia', 'link', 'https://drive.google.com/x')) as ev \gset
do $$ begin perform public.church_event_save(jsonb_build_object('church_id', t_id('Oakland'), 'event_date', '1990-01-01', 'title', 'Mal', 'link', 'javascript:alert(1)')); raise notice 'FAIL bad link'; exception when others then raise notice 'ok https links only: %', sqlerrm; end $$;
select 'timeline' t, source, kind, title from public.church_timeline(:'oak') order by event_date;
-- the zone reads it, cannot edit
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d3","email":"zona@iddieua.org"}', true);
select 'zone reads' t, count(*), bool_or(can_edit) from public.church_timeline(:'oak');
select public.church_event_save(jsonb_build_object('id', :'ev', 'event_date', '1985-06-01', 'title', 'Fundación')) is not null as zone_can_edit_as_manager;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","email":"enc@iddioakland.org"}', true);
select public.church_event_remove(:'ev', 'duplicado');
select 'after remove' t, count(*) from public.church_timeline(:'oak') where source = 'evento';
rollback;
