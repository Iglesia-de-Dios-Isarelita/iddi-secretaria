-- The order of a service. Ends in rollback.
\set ON_ERROR_STOP 1
begin;
\ir ../../supabase/migrations/20261227010000_service_order.sql
select id as oak from organizations where name = 'Oakland' and kind = 'church' \gset
select id as lodi from organizations where name = 'Lodi' and kind = 'church' \gset
select id as juv from organizations where parent_id = :'oak' and subtype = 'juvenil' limit 1 \gset
insert into people(id, church_id, first_name, last_name, email) values ('00000000-0000-0000-0000-0000000000c1', :'oak', 'Sara', 'Juvenil', 'juv@iddioakland.org'), ('00000000-0000-0000-0000-0000000000c2', :'oak', 'Dan', 'Obrero', null),
 ('00000000-0000-0000-0000-0000000000c3', :'oak', 'Mia', 'Miembro', null), ('00000000-0000-0000-0000-0000000000c4', :'lodi', 'Leo', 'Lodi', null);
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000d1', 'juv@iddioakland.org');
update people set user_id = '00000000-0000-0000-0000-0000000000d1' where id = '00000000-0000-0000-0000-0000000000c1' and user_id is null;
insert into obreros(person_id, rank, status) values ('00000000-0000-0000-0000-0000000000c2', 'diacono', 'active');
insert into positions(person_id, organization_id, title) values ('00000000-0000-0000-0000-0000000000c1', :'juv', 'secretario');
insert into memberships(person_id, organization_id) values ('00000000-0000-0000-0000-0000000000c1', :'juv');
select set_config('t.oak', :'oak', true), set_config('t.juv', :'juv', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","email":"juv@iddioakland.org"}', true);
create function pg_temp.save(steps jsonb) returns uuid language sql as $$ select public.service_save(jsonb_build_object('church_id', current_setting('t.oak'), 'society_id', current_setting('t.juv'), 'service_date', current_date, 'service_type', 'juvenil',
  'preacher_person', '00000000-0000-0000-0000-0000000000c2', 'superintendent_person', '00000000-0000-0000-0000-0000000000c1', 'citations', '[{"reference":"Juan 3:2, 5, 7"}]'::jsonb, 'program', steps)) $$;
do $$ declare n text; r record; begin
  select string_agg(name, ',') into n from public.service_people(current_setting('t.oak')::uuid, current_setting('t.juv')::uuid) where id::text like '00000000%';
  if n <> 'Dan Obrero,Sara Juvenil' then raise exception 'FAIL people: %', n; end if; raise notice 'ok society officer sees the obreros and her own group only';
  perform pg_temp.save('[{"kind":"canto","text":"Canto 5"},{"kind":"oracion","person":"00000000-0000-0000-0000-0000000000c2"},{"kind":"oracion","name":"Hno. Visita"},{"kind":"predicacion"},{"kind":"canto","text":"Canto 9"},{"kind":"lectura_ley","person":"00000000-0000-0000-0000-0000000000c1","refs":["Deuteronomio 6:4","","Salmos 1:1"]}]');
  select * into r from public.services_list(current_setting('t.juv')::uuid, current_date, current_date);
  if r.superintendent <> 'Sara Juvenil' or r.songs <> 'Canto 5' || chr(10) || 'Canto 9' or jsonb_array_length(r.program) <> 6 or r.program -> 1 ->> 'name' <> 'Dan Obrero' or r.program -> 5 -> 'refs' <> '["Deuteronomio 6:4","Salmos 1:1"]'::jsonb then raise exception 'FAIL %', r; end if;
  raise notice 'ok order saved and read back';
  begin perform pg_temp.save('[{"kind":"oracion","person":"00000000-0000-0000-0000-0000000000c4"}]'); raise exception 'FAIL other church'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok refused: %', sqlerrm; end;
  begin perform pg_temp.save('[{"kind":"baile"}]'); raise exception 'FAIL kind'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok refused: %', sqlerrm; end;
  begin perform public.service_people((select id from public.org_tree() where name = 'Lodi' and kind = 'church'), null); raise exception 'FAIL lodi people'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok refused: %', sqlerrm; end;
end $$;
rollback;
