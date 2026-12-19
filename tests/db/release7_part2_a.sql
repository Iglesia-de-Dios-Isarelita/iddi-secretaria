\set ON_ERROR_STOP 1
begin;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
create function public.t_id(p text) returns uuid language sql security definer set search_path = public as $$
  select case when p like 'org:%' then (select id from organizations where name = substr(p, 5) order by kind limit 1)
              when p = 'last_agreement' then (select id from local_agreements order by number desc limit 1)
              when p = 'first_minute' then (select id from minutes order by created_at limit 1) end $$;
grant execute on function public.t_id(text) to authenticated;
-- people and positions in Oakland and Lodi (as the database owner)
select id as oak from organizations where name='Oakland' and kind='church' \gset
select id as lodi from organizations where name='Lodi' and kind='church' \gset
select id as zsw from organizations where name='Zona Suroeste' \gset
insert into people(id, church_id, first_name, last_name, email, sex, birth_date) values
 ('00000000-0000-0000-0000-0000000000a1', :'oak', 'Salomón', 'Hernández', 'secretario@iddioakland.org', 'M', '1980-01-01'),
 ('00000000-0000-0000-0000-0000000000a2', :'oak', 'Daniel', 'Pérez', 'encargado@iddioakland.org', 'M', '1970-01-01'),
 ('00000000-0000-0000-0000-0000000000a3', :'oak', 'Luis', 'Castro', null, 'M', '2000-01-01'),
 ('00000000-0000-0000-0000-0000000000a4', :'lodi', 'Pedro', 'Gil', 'secretario@iddilodi.org', 'M', '1985-01-01'),
 ('00000000-0000-0000-0000-0000000000a5', :'oak', 'Marta', 'Ríos', 'tesorero@iddioakland.org', 'F', '1990-01-01'),
 ('00000000-0000-0000-0000-0000000000a6', :'lodi', 'Ruth', 'Medina', 'ruth@iddieua.org', 'F', '1990-01-01'),
 ('00000000-0000-0000-0000-0000000000a7', :'zsw', 'Joel', 'Navarro', 'zona@iddieua.org', 'M', '1975-01-01');
update people set church_id = :'lodi' where id = '00000000-0000-0000-0000-0000000000a7'; -- a person needs a church; zone secretary lives in Lodi
insert into positions(person_id, organization_id, title) values
 ('00000000-0000-0000-0000-0000000000a1', :'oak', 'secretario'), ('00000000-0000-0000-0000-0000000000a2', :'oak', 'encargado'),
 ('00000000-0000-0000-0000-0000000000a6', :'lodi', 'secretario'), ('00000000-0000-0000-0000-0000000000a7', :'zsw', 'secretario');
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000b1', 'secretario@iddioakland.org'), ('00000000-0000-0000-0000-0000000000b2', 'encargado@iddioakland.org'),
 ('00000000-0000-0000-0000-0000000000b6', 'ruth@iddieua.org'), ('00000000-0000-0000-0000-0000000000b7', 'zona@iddieua.org');
update people set user_id = '00000000-0000-0000-0000-0000000000b1' where id = '00000000-0000-0000-0000-0000000000a1';
update people set user_id = '00000000-0000-0000-0000-0000000000b2' where id = '00000000-0000-0000-0000-0000000000a2';
update people set user_id = '00000000-0000-0000-0000-0000000000b6' where id = '00000000-0000-0000-0000-0000000000a6';
update people set user_id = '00000000-0000-0000-0000-0000000000b7' where id = '00000000-0000-0000-0000-0000000000a7';
insert into services(church_id, service_date, service_type, title, topic, men, women, youth, children, visitors, preacher_name) values
 (:'oak', current_date - 6, 'sabado', 'La fe que vence', 'puntos_de_fe', 10, 12, 5, 4, 2, 'Hno. Joel'),
 (:'lodi', current_date - 6, 'sabado', 'Las setenta semanas', 'profetico', 5, 6, 2, 2, 0, null);
insert into service_citations(service_id, ord, reference, comment) select id, 1, 'Daniel 9:24', 'Las semanas' from services where title='Las setenta semanas';

-- ===== as the Secretario local of Oakland =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","email":"secretario@iddioakland.org","role":"authenticated"}', true);
set local role authenticated;
-- marriages
select public.marriage_save(jsonb_build_object('church_id', :'oak', 'marriage_date', current_date - 3, 'spouse1_id', '00000000-0000-0000-0000-0000000000a3', 'spouse2_name', 'Raquel Soto', 'officiant', 'Hno. Daniel', 'witness1', 'Ana')) as mar \gset
select 'marriages_list' t, spouse1, spouse2, officiant from public.marriages_list(:'oak', null);
select 'person_marriages' t, spouse, marriage_date = current_date - 3 ok from public.person_marriages('00000000-0000-0000-0000-0000000000a3');
do $$ begin perform public.marriage_save(jsonb_build_object('church_id', t_id('org:Oakland'), 'marriage_date', current_date + 3, 'spouse1_name','A','spouse2_name','B')); raise notice 'FAIL future marriage accepted'; exception when others then raise notice 'ok future refused: %', sqlerrm; end $$;
do $$ begin perform public.marriage_save(jsonb_build_object('church_id', t_id('org:Lodi'), 'marriage_date', current_date, 'spouse1_name','A','spouse2_name','B')); raise notice 'FAIL other church accepted'; exception when others then raise notice 'ok other church refused: %', sqlerrm; end $$;
do $$ begin perform public.marriage_save(jsonb_build_object('church_id', t_id('org:Oakland'), 'marriage_date', current_date, 'spouse1_name','A')); raise notice 'FAIL one spouse accepted'; exception when others then raise notice 'ok one spouse refused: %', sqlerrm; end $$;
select public.marriage_remove(:'mar', 'Registrado por error');
select 'after remove' t, count(*) from public.marriages_list(:'oak', null);
-- region summary: a church secretary may not read the zone
do $$ begin perform public.region_summary(t_id('org:Zona Suroeste')); raise notice 'FAIL local read zone'; exception when others then raise notice 'ok local cannot read zone: %', sqlerrm; end $$;
-- transfer Luis to Lodi
select public.transfer_request('00000000-0000-0000-0000-0000000000a3', :'lodi', 'Se mudó') as tr \gset
-- finance link: Marta named tesorero
reset role;
insert into positions(id, person_id, organization_id, title, contact_email) values ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a5', :'oak', 'tesorero', 'tesorero@iddioakland.org');
set local role authenticated;
select 'finance payload' t, public.finance_link_payload('00000000-0000-0000-0000-0000000000c5');
select public.finance_link_mark('00000000-0000-0000-0000-0000000000c5', 'enviado', 'Esperando aprobación en Finanzas');
select 'finance_links' t, finance_status, finance_note from public.finance_links(:'oak');
-- sermon library
select 'sermons all' t, count(*) from public.sermons_search(null, null, null, 0);
select 'sermons q' t, title, citations from public.sermons_search('Daniel 9', null, null, 0);
select 'sermons topic' t, count(*) from public.sermons_search(null, 'puntos_de_fe', null, 0);
-- minutes
select public.minute_save(jsonb_build_object('organization_id', :'oak', 'meeting_date', current_date - 1, 'title', 'Junta de directiva', 'body', 'Se oró', 'agreements', jsonb_build_array(jsonb_build_object('body','Reparar el techo'), jsonb_build_object('body','Ir a la convención')))) as mn \gset
select 'agreements' t, number, status from public.agreements_list(:'oak', null) order by number;
select public.agreement_status((select id from public.agreements_list(:'oak', null) order by number limit 1), 'cumplido', null);
do $$ begin perform public.agreement_status(t_id('last_agreement'), 'derogado', ''); raise notice 'FAIL repeal without reason'; exception when others then raise notice 'ok repeal needs reason: %', sqlerrm; end $$;
do $$ begin perform public.minute_remove(t_id('first_minute'), 'error'); raise notice 'FAIL removed minute with fulfilled agreement'; exception when others then raise notice 'ok minute with fulfilled agreement kept: %', sqlerrm; end $$;
select public.minute_save(jsonb_build_object('organization_id', :'oak', 'meeting_date', current_date, 'title', 'Otra junta', 'agreements', jsonb_build_array(jsonb_build_object('body','Tercer acuerdo')))) as mn2 \gset
reset role; select 'numbering' t, string_agg(number, ',' order by number) from local_agreements; set local role authenticated;
-- calendar payload: meeting
reset role;
insert into meetings(id, organization_id, title, first_date, start_time, repeat) values ('00000000-0000-0000-0000-0000000000d1', :'oak', 'Junta de directiva', current_date + 7, '19:00', 'biweekly');
set local role authenticated;
select 'calendar meeting' t, public.calendar_payload('meeting', '00000000-0000-0000-0000-0000000000d1') ->> 'title', public.calendar_payload('meeting', '00000000-0000-0000-0000-0000000000d1') ->> 'repeat';
select public.calendar_sync_mark('meeting', '00000000-0000-0000-0000-0000000000d1', 'gev1', 'ok', null);
select 'calendar mine' t, * from public.calendar_mine('meeting');

-- ===== as the Secretaria of Lodi =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b6","email":"ruth@iddieua.org","role":"authenticated"}', true);
select 'lodi transfers' t, person, direction, can_decide from public.transfers_list(:'lodi');
do $$ begin perform public.minutes_list(t_id('org:Oakland'), null); raise notice 'FAIL Lodi read Oakland minutes'; exception when others then raise notice 'ok minutes private: %', sqlerrm; end $$;
do $$ begin perform public.finance_link_payload('00000000-0000-0000-0000-0000000000c5'); raise notice 'FAIL Lodi got Oakland tesorero'; exception when others then raise notice 'ok finance payload private: %', sqlerrm; end $$;
do $$ begin perform public.calendar_payload('meeting', '00000000-0000-0000-0000-0000000000d1'); raise notice 'FAIL Lodi calendar Oakland meeting'; exception when others then raise notice 'ok calendar private: %', sqlerrm; end $$;
select public.transfer_decide(:'tr', true, 'Bienvenido');
select 'lodi sees sermons' t, count(*) from public.sermons_search(null, null, null, 0);

-- ===== as the Secretario de zona =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b7","email":"zona@iddieua.org","role":"authenticated"}', true);
select 'zone summary' t, jsonb_array_length(public.region_summary(:'zsw') -> 'churches') churches,
  (select c from jsonb_array_elements(public.region_summary(:'zsw') -> 'churches') c where c ->> 'name' = 'Oakland') oak;
select 'zone summary lodi' t, (select c ->> 'members' || ' members, vacant ' || (c -> 'vacant')::text from jsonb_array_elements(public.region_summary(:'zsw') -> 'churches') c where c ->> 'name' = 'Lodi');
do $$ begin perform public.region_summary(t_id('org:Zona Central')); raise notice 'FAIL zone read other zone'; exception when others then raise notice 'ok other zone refused: %', sqlerrm; end $$;
reset role;
select 'luis now in' t, o.name, pe.came_from from people pe join organizations o on o.id = pe.church_id where pe.id = '00000000-0000-0000-0000-0000000000a3';
select 'audit' t, action, count(*) from audit_log group by action order by action;
rollback;
