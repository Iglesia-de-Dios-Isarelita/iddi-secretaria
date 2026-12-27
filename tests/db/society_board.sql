-- Directiva of a sociedad, the directory of a sociedad and the acta. Ends in rollback.
\set ON_ERROR_STOP 1
begin;
select id as oak from organizations where name = 'Oakland' and kind = 'church' \gset
select id as lodi from organizations where name = 'Lodi' and kind = 'church' \gset
select id as juv from organizations where parent_id = :'oak' and subtype = 'juvenil' limit 1 \gset
select id as juv2 from organizations where parent_id = :'lodi' and subtype = 'juvenil' limit 1 \gset
select id as fem2 from organizations where parent_id = :'lodi' and subtype = 'femenil' limit 1 \gset
update positions set end_date = current_date where end_date is null;
create temp table pp(n int, org uuid, title text, church uuid); insert into pp values (1, :'oak', 'encargado', :'oak'), (2, :'juv', 'encargado', :'oak'), (3, :'juv', 'secretario', :'oak'), (4, null, null, :'oak'), (5, null, null, :'oak'), (6, :'juv2', 'secretario', :'lodi'), (7, :'fem2', 'secretario', :'lodi'), (8, :'juv2', 'ayudante', :'lodi'), (9, :'oak', 'secretario', :'oak');
insert into people(id, church_id, first_name, last_name, email) select ('00000000-0000-0000-0000-0000000000c' || n)::uuid, church, 'P' || n, 'X', 'p' || n || '@iddioakland.org' from pp;
insert into auth.users(id, email) select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, 'p' || n || '@iddioakland.org' from pp;
update people p set user_id = u.id from auth.users u where lower(p.email) = u.email and p.user_id is null;
insert into positions(person_id, organization_id, title) select ('00000000-0000-0000-0000-0000000000c' || n)::uuid, org, title::position_title from pp where org is not null;
select set_config('t.oak', :'oak', true), set_config('t.juv', :'juv', true) \g /dev/null
create function pg_temp.be(n int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d' || n, 'email', 'p' || n || '@iddioakland.org')::text, true) $$;
create function pg_temp.want(label text, got text, exp text) returns void language plpgsql as $$ begin if got is distinct from exp then raise exception 'FAIL %: got %, wanted %', label, got, exp; end if; raise notice 'ok %', label; end $$;
create function pg_temp.refuse(label text, q text) returns void language plpgsql as $$ begin begin execute q; exception when others then raise notice 'ok refused, %: %', label, sqlerrm; return; end; raise exception 'FAIL allowed: %', label; end $$;
create function pg_temp.put(p int, title text, custom text default null) returns text language sql as $$ select public.board_set(jsonb_build_object('organization_id', current_setting('t.juv'), 'person_id', '00000000-0000-0000-0000-0000000000c' || p, 'title', title, 'custom_title', custom)) $$;
create function pg_temp.held() returns text language sql as $$ select string_agg(coalesce(h ->> 'custom_title', h ->> 'title') || '=' || (h ->> 'person'), ' ' ) from jsonb_array_elements(public.board_get(current_setting('t.juv')::uuid) -> 'held') h $$;
set local role authenticated;
do $$ declare q uuid; m uuid; x text; begin
  perform pg_temp.be(3); perform pg_temp.want('secretario proposes the tesorero', pg_temp.put(4, 'tesorero'), 'proposed');
  perform pg_temp.want('nothing changes until it is approved', pg_temp.held(), 'encargado=P2 X secretario=P3 X');
  perform pg_temp.refuse('secretario cannot choose the Encargado', 'select pg_temp.put(4, ''encargado'')');
  perform pg_temp.refuse('someone of another church', 'select pg_temp.put(6, ''tesorero'')');
  perform pg_temp.want('a second choice takes the place of the first', pg_temp.put(5, 'tesorero'), 'proposed');
  select id into q from public.board_pending(current_setting('t.oak')::uuid) limit 0;
  perform pg_temp.refuse('sociedad cannot see what waits for the church', format('select * from public.board_pending(%L)', current_setting('t.oak')));
  perform pg_temp.be(9); select string_agg(b.person || ':' || b.can_decide, ',') into x from public.board_pending(current_setting('t.oak')::uuid) b; perform pg_temp.want('one waiting; the Secretario local sees it but does not decide', x, 'P5 X:false');
  select b.id into q from public.board_pending(current_setting('t.oak')::uuid) b;
  perform pg_temp.refuse('Secretario local cannot approve', format('select public.board_decide(%L, true, null)', q));
  perform pg_temp.be(3); perform pg_temp.refuse('secretario cannot approve his own', format('select public.board_decide(%L, true, null)', q));
  perform pg_temp.be(1); perform public.board_decide(q, true, null); perform pg_temp.want('approved by the Encargado local', pg_temp.held(), 'encargado=P2 X secretario=P3 X tesorero=P5 X');
  perform pg_temp.be(2); perform pg_temp.want('Encargado de sociedad names directly', pg_temp.put(4, 'otro', 'Departamento social'), 'named');
  perform pg_temp.put(5, 'otro', 'departamento social'); perform pg_temp.put(4, 'otro', 'Departamento espiritual');
  perform pg_temp.want('an optional one is replaced, not repeated', pg_temp.held(), 'encargado=P2 X secretario=P3 X tesorero=P5 X Departamento espiritual=P4 X departamento social=P5 X');
  perform pg_temp.be(3); perform pg_temp.put(4, 'ayudante'); perform pg_temp.be(1); select b.id into q from public.board_pending(current_setting('t.oak')::uuid) b;
  perform pg_temp.refuse('not approved without a reason', format('select public.board_decide(%L, false, '''')', q)); perform public.board_decide(q, false, 'Mejor otra persona');
  perform pg_temp.be(3); perform pg_temp.want('the secretario sees why', public.board_get(current_setting('t.juv')::uuid) -> 'proposals' -> 0 ->> 'note', 'Mejor otra persona');
  select string_agg(d.person_name, ',' order by d.person_name) into x from public.directory(null, null) d; perform pg_temp.want('directory of a sociedad: only its kind, no ayudante, no Femenil, no church', x, 'P2 X,P3 X,P5 X,P6 X');
  m := public.minute_save(jsonb_build_object('organization_id', current_setting('t.juv'), 'meeting_date', current_date, 'title', 'Reunión', 'body', 'B', 'attendees', 'P2 X', 'details', '{"place":"Salón","start_time":"14:00","bad":"x"}'::jsonb,
    'present', '[{"person":"a","name":"P2 X","role":"Encargado","grp":"directiva"},{"name":"Visita","grp":"otro"},{"name":" "}]'::jsonb));
  select jsonb_array_length(d.present) || '/' || (d.details::text) into x from public.minute_docs(current_setting('t.juv')::uuid, null) d where d.id = m; perform pg_temp.want('acta keeps who was present and the details', x, '2/{"place": "Salón", "start_time": "14:00"}');
  perform pg_temp.be(1); select string_agg(d.person_name, ',' order by d.person_name) into x from public.directory(null, null) d; perform pg_temp.want('directory of the church is complete', x, (select string_agg(n, ',' order by n) from unnest(array['P1 X','P2 X','P3 X','P4 X','P5 X','P5 X','P6 X','P7 X','P8 X','P9 X']) n));
end $$;
reset role;
select count(*) || ' complete notice(s): ' || max(body) from notifications where title like 'Directiva completa%';
rollback;
