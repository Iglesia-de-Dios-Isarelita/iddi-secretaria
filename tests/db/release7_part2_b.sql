\set ON_ERROR_STOP 1
begin;
grant all on all tables in schema public to anon, authenticated, service_role;
create function public.t_id(p text) returns uuid language sql security definer set search_path = public as $$ select id from organizations where name = p order by kind limit 1 $$;
grant execute on function public.t_id(text) to authenticated;
select id as oak from organizations where name='Oakland' and kind='church' \gset
insert into organizations(id, kind, name, parent_id, subtype) values ('00000000-0000-0000-0000-0000000000e1', 'society', 'Sociedad Juvenil', :'oak', 'juvenil');
insert into people(id, church_id, first_name, last_name, email, preaches) values
 ('00000000-0000-0000-0000-0000000000a1', :'oak', 'Abel', 'Predicador', 'abel@iddieua.org', true),
 ('00000000-0000-0000-0000-0000000000a2', :'oak', 'Ana', 'Juvenil', 'juvenil@iddioakland.org', false),
 ('00000000-0000-0000-0000-0000000000a3', :'oak', 'Nadie', 'Sin cargo', 'nadie@iddioakland.org', false);
insert into positions(person_id, organization_id, title) values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000e1', 'secretario');
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000b1','abel@iddieua.org'),('00000000-0000-0000-0000-0000000000b2','juvenil@iddioakland.org'),('00000000-0000-0000-0000-0000000000b3','nadie@iddioakland.org');
update people set user_id = ('00000000-0000-0000-0000-0000000000b' || right(id::text, 1))::uuid;
insert into preaching_assignments(id, church_id, service_date, service_time, preacher_person, status) values ('00000000-0000-0000-0000-0000000000f1', :'oak', current_date + 10, '10:00', '00000000-0000-0000-0000-0000000000a1', 'confirmado');
insert into files(id, created_by, purpose, organization_id, name, mime, size_bytes, status, drive_file_id) values ('00000000-0000-0000-0000-0000000000f9', null, 'org_document', :'oak', 'p.pdf', 'application/pdf', 10, 'active', 'g1');
insert into services(church_id, service_date, service_type, title, presentation_file) values (:'oak', current_date - 1, 'sabado', 'Con presentación', '00000000-0000-0000-0000-0000000000f9');
set local role authenticated;
-- the preacher without a position
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","email":"abel@iddieua.org"}', true);
select 'preacher sermons' t, count(*) from public.sermons_search(null, null, null, 0);
select 'preacher opens presentation' t, public.file_open('00000000-0000-0000-0000-0000000000f9') ->> 'drive_id';
select 'preacher calendar' t, public.calendar_payload('preaching', '00000000-0000-0000-0000-0000000000f1') ->> 'title', public.calendar_payload('preaching', '00000000-0000-0000-0000-0000000000f1') ->> 'active';
-- the society secretary
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","email":"juvenil@iddioakland.org"}', true);
select public.minute_save(jsonb_build_object('organization_id', '00000000-0000-0000-0000-0000000000e1', 'meeting_date', current_date, 'title', 'Reunión juvenil', 'agreements', jsonb_build_array(jsonb_build_object('body', 'Ensayo los viernes'))));
select 'society agreements' t, number from public.agreements_list('00000000-0000-0000-0000-0000000000e1', null);
do $$ begin perform public.minutes_list(t_id('Oakland'), null); raise notice 'FAIL society read board'; exception when others then raise notice 'ok board minutes private from society: %', sqlerrm; end $$;
do $$ begin perform public.calendar_payload('preaching', '00000000-0000-0000-0000-0000000000f1'); raise notice 'FAIL other person preaching calendar'; exception when others then raise notice 'ok preaching calendar only for the preacher: %', sqlerrm; end $$;
-- someone with no position and not a preacher
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b3","email":"nadie@iddioakland.org"}', true);
do $$ begin perform public.sermons_search(null, null, null, 0); raise notice 'FAIL member read sermons'; exception when others then raise notice 'ok sermons only for preachers and officers: %', sqlerrm; end $$;
do $$ begin perform public.file_open('00000000-0000-0000-0000-0000000000f9'); raise notice 'FAIL member opened presentation'; exception when others then raise notice 'ok presentation closed to others: %', sqlerrm; end $$;
rollback;
