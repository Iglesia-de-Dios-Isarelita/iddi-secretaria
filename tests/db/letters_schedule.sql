-- Official letters and the schedule of sociedades. Ends in rollback.
\set ON_ERROR_STOP 1
begin;
select id as oak, parent_id as zsw from organizations where name = 'Oakland' and kind = 'church' \gset
select id as lodi from organizations where name = 'Lodi' and kind = 'church' \gset
select id as juv from organizations where parent_id = :'oak' and subtype = 'juvenil' limit 1 \gset
select id as usa from organizations where kind = 'national' and zone_officers \gset
select id as sv from organizations where kind = 'national' and not zone_officers \gset
select c.id as soy from organizations c join organizations z on z.id = c.parent_id where z.parent_id = :'sv' and c.kind = 'church' and c.active limit 1 \gset
update positions set end_date = current_date where end_date is null;
create temp table pp(n int, org uuid, title text, church uuid);
insert into pp values (1, :'oak', 'secretario', :'oak'), (2, :'zsw', 'secretario', :'oak'), (3, :'usa', 'secretario', :'oak'), (4, :'usa', 'encargado', :'oak'), (5, :'sv', 'encargado', :'soy'), (6, :'juv', 'secretario', :'oak'), (7, :'soy', 'secretario', :'soy'), (8, null, null, :'oak'), (9, null, null, :'lodi');
insert into people(id, church_id, first_name, last_name, email) select ('00000000-0000-0000-0000-0000000000c' || n)::uuid, church, 'P' || n, 'X', 'p' || n || case when n = 8 then '@gmail.com' else '@iddioakland.org' end from pp;
insert into auth.users(id, email) select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, 'p' || n || case when n = 8 then '@gmail.com' else '@iddioakland.org' end from pp;
update people p set user_id = u.id from auth.users u where lower(p.email) = u.email and p.user_id is null;
insert into people(id, church_id, first_name, last_name) values ('00000000-0000-0000-0000-0000000000e1', :'oak', 'Sin', 'App');
insert into positions(person_id, organization_id, title) select ('00000000-0000-0000-0000-0000000000c' || n)::uuid, org, title::position_title from pp where org is not null;
insert into obreros(person_id, rank, status) values ('00000000-0000-0000-0000-0000000000c9', 'diacono', 'active');
update people set preaches = true where id = '00000000-0000-0000-0000-0000000000c9';
select set_config('t.oak', :'oak', true), set_config('t.zsw', :'zsw', true), set_config('t.usa', :'usa', true), set_config('t.sv', :'sv', true), set_config('t.soy', :'soy', true), set_config('t.juv', :'juv', true), set_config('t.lodi', :'lodi', true) \g /dev/null
create function pg_temp.be(n int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d' || n, 'email', 'p' || n || case when n = 8 then '@gmail.com' else '@iddioakland.org' end)::text, true) $$;
create function pg_temp.o(k text) returns uuid language sql as $$ select current_setting('t.' || k)::uuid $$;
create function pg_temp.sig(n int) returns jsonb language sql as $$ select jsonb_build_object('method', 'typed', 'typed_name', 'P' || n || ' X') $$;
create function pg_temp.send(n int, org text, reach text, aud text default 'office') returns uuid language plpgsql as $$ begin perform pg_temp.be(n); return public.letter_send(jsonb_build_object('origin_org', pg_temp.o(org), 'reach', reach, 'audience', aud, 'title', 'T', 'body', 'B'), pg_temp.sig(n)); end $$;
create function pg_temp.ok(n int, id uuid, org text) returns void language plpgsql as $$ begin perform pg_temp.be(n); perform public.letter_decide(id, pg_temp.o(org), true, null, pg_temp.sig(n)); end $$;
create function pg_temp.st(id uuid, org text) returns text language sql as $$ select (public.letter_get(id, pg_temp.o(org))) ->> 'status' $$;
create function pg_temp.want(label text, got text, exp text) returns void language plpgsql as $$ begin if got is distinct from exp then raise exception 'FAIL %: got %, wanted %', label, got, exp; end if; raise notice 'ok %', label; end $$;
create function pg_temp.refuse(label text, q text) returns void language plpgsql as $$ begin begin execute q; exception when others then raise notice 'ok refused, %: %', label, sqlerrm; return; end; raise exception 'FAIL allowed: %', label; end $$;
create function pg_temp.box(id uuid, org text) returns text language sql as $$ select coalesce((select l.box || ':' || l.my_turn from public.letters_list(pg_temp.o(org)) l where l.id = $1), 'none') $$;
set local role authenticated;
do $$ declare a uuid; b uuid; r jsonb; d date := current_date + 14; x text; begin
  a := pg_temp.send(1, 'oak', 'church'); perform pg_temp.want('local letter needs no approval', pg_temp.st(a, 'oak'), 'approved');
  perform pg_temp.be(2); perform pg_temp.want('a local letter does not go to the zone', pg_temp.box(a, 'zsw'), 'none');
  a := pg_temp.send(1, 'oak', 'zone'); perform pg_temp.want('church to zone waits', pg_temp.st(a, 'oak'), 'review');
  perform pg_temp.refuse('the church cannot sign for the zone', format('select pg_temp.ok(1, %L, ''zsw'')', a));
  perform pg_temp.be(2); perform pg_temp.want('zone sees its turn', pg_temp.box(a, 'zsw'), 'steps:true');
  perform pg_temp.ok(2, a, 'zsw'); perform pg_temp.want('zone signed', pg_temp.st(a, 'zsw'), 'approved');
  a := pg_temp.send(1, 'oak', 'national', 'churches');
  perform pg_temp.be(3); perform pg_temp.want('nation does not see it before the zone', pg_temp.box(a, 'usa'), 'none');
  perform pg_temp.refuse('nation cannot sign first', format('select pg_temp.ok(3, %L, ''usa'')', a));
  perform pg_temp.ok(2, a, 'zsw'); perform pg_temp.ok(3, a, 'usa'); perform pg_temp.want('one national signature is not enough', pg_temp.st(a, 'usa'), 'review');
  perform pg_temp.refuse('same person cannot sign twice', format('select pg_temp.ok(3, %L, ''usa'')', a));
  perform pg_temp.ok(4, a, 'usa'); perform pg_temp.want('both national signatures', pg_temp.st(a, 'usa'), 'approved');
  perform pg_temp.be(1); perform pg_temp.want('number', (public.letter_get(a, pg_temp.o('oak'))) ->> 'number', 'CAR-IG-' || extract(year from current_date) || '-003');
  perform pg_temp.refuse('church cannot send international', 'select pg_temp.send(1, ''oak'', ''international'')');
  a := pg_temp.send(3, 'usa', 'international'); perform pg_temp.be(5); perform pg_temp.want('other country waits for our signatures', pg_temp.box(a, 'sv'), 'none');
  perform pg_temp.ok(4, a, 'usa'); perform pg_temp.be(5); perform pg_temp.want('other country has its turn', pg_temp.box(a, 'sv'), 'steps:true');
  perform public.letter_decide(a, pg_temp.o('sv'), false, 'Falta la fecha', null); perform pg_temp.be(3); perform pg_temp.want('returned', pg_temp.st(a, 'usa'), 'returned');
  perform public.letter_send(jsonb_build_object('id', a, 'reach', 'international', 'title', 'T2', 'body', 'B2'), pg_temp.sig(3)); perform pg_temp.ok(4, a, 'usa'); perform pg_temp.ok(5, a, 'sv'); perform pg_temp.want('international approved', pg_temp.st(a, 'sv'), 'approved');
  a := pg_temp.send(7, 'soy', 'national'); perform pg_temp.ok(5, a, 'sv'); perform pg_temp.want('El Salvador: straight to the nation, one signature', pg_temp.st(a, 'sv'), 'approved');
  perform pg_temp.refuse('El Salvador has no zone to send to', 'select pg_temp.send(7, ''soy'', ''zone'')');
  perform pg_temp.refuse('society officer sends no official letter', 'select pg_temp.send(6, ''oak'', ''church'')');
  perform pg_temp.refuse('society officer reads no letters', format('select count(*) from public.letters_list(%L)', pg_temp.o('oak')));
  -- schedule
  perform pg_temp.be(6);
  select string_agg(p.grp, ',' order by p.id) into x from public.duty_people(pg_temp.o('oak'), pg_temp.o('juv')) p where p.id in ('00000000-0000-0000-0000-0000000000c8', '00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000e1');
  perform pg_temp.want('sociedad may choose obreros of the zone and the grey', x, 'grey,obrero,grey');
  r := public.duties_save(jsonb_build_object('church_id', pg_temp.o('oak'), 'society_id', pg_temp.o('juv'), 'add', jsonb_build_array(
    jsonb_build_object('service_date', d, 'service_time', '14:00', 'service_type', 'juvenil', 'role', 'predicador', 'person', '00000000-0000-0000-0000-0000000000c9'),
    jsonb_build_object('service_date', d, 'service_time', '14:00', 'service_type', 'juvenil', 'role', 'superintendente', 'person', '00000000-0000-0000-0000-0000000000c8'),
    jsonb_build_object('service_date', d, 'service_time', '14:00', 'service_type', 'juvenil', 'role', 'dinamica', 'person', '00000000-0000-0000-0000-0000000000e1'),
    jsonb_build_object('service_date', d, 'service_time', '14:00', 'service_type', 'juvenil', 'role', 'refrigerio', 'name', 'Familia López'),
    jsonb_build_object('service_date', d, 'service_time', '14:00', 'service_type', 'juvenil', 'role', 'predicador', 'name', 'Otro'))));
  perform pg_temp.want('saved and skipped', (r ->> 'saved') || '/' || (r -> 'skipped' -> 0 ->> 'why'), '4/taken');
  select string_agg(l.role || ':' || l.status || ':' || l.no_app, ' ') into x from public.duties_list(pg_temp.o('juv'), d, d) l;
  perform pg_temp.want('who gets a request and who is written down', x, 'superintendente:pendiente:false predicador:pendiente:false dinamica:confirmado:true refrigerio:confirmado:true');
  perform pg_temp.refuse('sociedad cannot schedule for the church', format('select public.duties_save(%L)', jsonb_build_object('church_id', pg_temp.o('oak'))));
  perform pg_temp.be(8); select m.id into b from public.my_duties() m; perform public.preaching_answer(b, true, null); perform pg_temp.want('a member with Gmail accepts', (select m.status from public.my_duties() m), 'confirmado');
  perform pg_temp.be(1);
  r := public.duties_save(jsonb_build_object('church_id', pg_temp.o('oak'), 'add', jsonb_build_array(jsonb_build_object('service_date', d, 'service_time', '10:00', 'service_type', 'sabado', 'role', 'superintendente', 'person', '00000000-0000-0000-0000-0000000000c9'),
    jsonb_build_object('service_date', d, 'service_type', 'sabado', 'role', 'predicador', 'person', '00000000-0000-0000-0000-0000000000c8'))));
  perform pg_temp.want('the church gives the same obrero another part; the grey does not lead the big services', (r ->> 'saved') || '/' || (r -> 'skipped' -> 0 ->> 'why'), '1/who');
  perform pg_temp.be(2);
  r := public.duties_save(jsonb_build_object('church_id', pg_temp.o('lodi'), 'add', jsonb_build_array(jsonb_build_object('service_date', d, 'service_time', '16:00', 'service_type', 'sabado_tarde', 'role', 'predicador', 'person', '00000000-0000-0000-0000-0000000000c9'),
    jsonb_build_object('service_date', d, 'service_time', '18:00', 'service_type', 'sabado_tarde', 'role', 'predicador', 'person', '00000000-0000-0000-0000-0000000000c9'))));
  perform pg_temp.want('another church two hours apart is refused, four hours is fine', (r ->> 'saved') || '/' || (r -> 'skipped' -> 0 ->> 'why'), '1/busy');
  perform pg_temp.be(6); r := public.duties_save(jsonb_build_object('church_id', pg_temp.o('oak'), 'society_id', pg_temp.o('juv'), 'cancel', jsonb_build_array(b))); perform pg_temp.want('sociedad changes its schedule', r ->> 'cancelled', '1');
  b := public.service_save(jsonb_build_object('church_id', pg_temp.o('oak'), 'society_id', pg_temp.o('juv'), 'service_date', current_date, 'service_type', 'juvenil', 'preacher_name', 'V', 'citations', '[{"reference":"Juan 3:2"}]'::jsonb, 'program', '[{"kind":"ley","name":"Quien leyó"}]'::jsonb));
  raise notice 'ok reading of the law saved';
end $$;
reset role;
select '  notice', title, body, link from notifications where title like 'Programa%' or title like 'Superint%' limit 3;
select '  person', title, body, link from person_notices order by created_at limit 6;
rollback;
