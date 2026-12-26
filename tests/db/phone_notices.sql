-- Phone notices: who hears about what. Ends in rollback. The local copy has no Vault or pg_net, so both are imitated here.
\set ON_ERROR_STOP 1
begin;
create schema if not exists vault; create table vault.secrets(name text, secret text);
create view vault.decrypted_secrets as select name, secret decrypted_secret from vault.secrets;
create function vault.create_secret(a text, b text, c text default '') returns uuid language sql as $$ insert into vault.secrets values (b, a); select gen_random_uuid() $$;
create schema if not exists net; create table public.sent(body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into public.sent values (body, headers); select 1::bigint $$;
\ir ../../supabase/migrations/20261226031000_phone_notices.sql
\ir ../../supabase/migrations/20261226031000_phone_notices.sql
select id as oak from organizations where name = 'Oakland' and kind = 'church' \gset
select id as lodi from organizations where name = 'Lodi' and kind = 'church' \gset
create temp table pp(n int, e text); insert into pp values (1,'enc@iddioakland.org'),(2,'sec@iddioakland.org'),(3,'miembro@gmail.com'),(4,'obr@iddioakland.org'),(5,'lodi@iddieua.org');
insert into people(id, church_id, first_name, last_name, email) select ('00000000-0000-0000-0000-0000000000c' || n)::uuid, case when n = 5 then :'lodi'::uuid else :'oak'::uuid end, 'P' || n, 'X', e from pp;
insert into auth.users(id, email) select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, e from pp;
update people p set user_id = u.id from auth.users u where lower(p.email) = u.email and p.user_id is null;
update positions set end_date = current_date where end_date is null and organization_id in (:'oak', :'lodi');
insert into positions(person_id, organization_id, title) values ('00000000-0000-0000-0000-0000000000c1', :'oak', 'encargado'), ('00000000-0000-0000-0000-0000000000c2', :'oak', 'secretario'), ('00000000-0000-0000-0000-0000000000c5', :'lodi', 'encargado');
grant execute on function public.push_subscribe(jsonb) to authenticated;
create function pg_temp.sub(n int, a text, e text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d' || n, 'email', (select email from auth.users where id = ('00000000-0000-0000-0000-0000000000d' || n)::uuid))::text, true);
  perform public.push_subscribe(jsonb_build_object('app', a, 'endpoint', e, 'p256dh', repeat('A', 87), 'auth', repeat('B', 22), 'language', 'es')); end $$;
select pg_temp.sub(n, a, 'https://fcm.googleapis.com/fcm/send/' || a || n) from (values (1,'secretaria'),(2,'secretaria'),(5,'secretaria'),(4,'secretaria'),(4,'obreros'),(1,'congregacion'),(2,'congregacion'),(3,'congregacion'),(5,'congregacion')) v(n, a);
do $$ begin perform pg_temp.sub(1, 'secretaria', 'https://evil.example.com/x'); raise exception 'FAIL foreign address'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end $$;
select secret as s from vault.secrets where name = 'push_hook' \gset
create function pg_temp.who(src text, i uuid, actor uuid default null) returns text language sql as $$ select string_agg(split_part(endpoint, '/', 6) || '[' || title || ' ' || link || ']', ',' order by endpoint) from public.push_targets((select secret from vault.secrets where name = 'push_hook'), src, i, actor) $$;
create function pg_temp.chk(what text, got text, want text) returns void language plpgsql as $$ begin if got is distinct from want then raise exception 'FAIL %: got %, wanted %', what, got, want; end if; raise notice 'ok %', what; end $$;
insert into notifications(id, organization_id, title, body, link) values ('00000000-0000-0000-0000-0000000000e1', :'oak', 'Aviso', 'detalle', '#/obreros/salidas');
select pg_temp.chk('church notice: its officers only', pg_temp.who('org', '00000000-0000-0000-0000-0000000000e1'), 'secretaria1[Aviso #/obreros/salidas],secretaria2[Aviso #/obreros/salidas]');
select pg_temp.chk('not to whoever caused it', pg_temp.who('org', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1'), 'secretaria2[Aviso #/obreros/salidas]');
insert into person_notices(id, person_id, title, body, link) values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c4', 'Predicar', 'x', '#/mis-predicaciones'), ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c1', 'Predicar', 'x', '#/agenda');
select pg_temp.chk('obrero: once, in Obreros', pg_temp.who('person', '00000000-0000-0000-0000-0000000000e2'), 'obreros4[Predicar #/agenda]');
select pg_temp.chk('without Obreros: in Secretaria', pg_temp.who('person', '00000000-0000-0000-0000-0000000000e3'), 'secretaria1[Predicar #/mis-predicaciones]');
insert into announcements(id, organization_id, title, body, status, author_user) values ('00000000-0000-0000-0000-0000000000e4', :'oak', 'Convivio', 'texto', 'draft', '00000000-0000-0000-0000-0000000000d2');
update announcements set status = 'pending' where id = '00000000-0000-0000-0000-0000000000e4';
select pg_temp.chk('announcement to approve: the Encargado', pg_temp.who('announcement', '00000000-0000-0000-0000-0000000000e4'), 'congregacion1[Anuncio por aprobar #/publicar]');
update announcements set status = 'published' where id = '00000000-0000-0000-0000-0000000000e4';
select pg_temp.chk('published: members of that church only', pg_temp.who('announcement', '00000000-0000-0000-0000-0000000000e4'), 'congregacion1[Convivio #/anuncios],congregacion2[Convivio #/anuncios],congregacion3[Convivio #/anuncios]');
insert into prayer_requests(id, person_id, church_id, body, only_encargado) values ('00000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-0000000000c3', :'oak', 'privado', true);
select pg_temp.chk('private prayer: only the Encargado, no text', pg_temp.who('prayer', '00000000-0000-0000-0000-0000000000e5'), 'congregacion1[Nueva petición de oración #/peticiones]');
update people set access_blocked_at = now() where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.chk('blocked person hears nothing', pg_temp.who('org', '00000000-0000-0000-0000-0000000000e1'), 'secretaria1[Aviso #/obreros/salidas]');
select pg_temp.chk('every new notice called the function', (select count(*)::text from sent where headers ->> 'x-push-secret' = :'s'), '6');
do $$ begin perform * from public.push_targets('wrong', 'org', '00000000-0000-0000-0000-0000000000e1', null); raise exception 'FAIL wrong secret'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end $$;
set local role authenticated;
do $$ begin perform * from public.push_subscriptions; raise exception 'FAIL table readable'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.push_keys(); raise exception 'FAIL keys readable'; exception when insufficient_privilege then null; end $$;
reset role;
select 'all ok';
rollback;
