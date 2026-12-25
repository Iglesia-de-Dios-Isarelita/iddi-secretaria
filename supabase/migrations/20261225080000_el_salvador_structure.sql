-- El Salvador as it is in Finance (19–24 Dec 2026): three zones (groups of churches only: El Salvador has no zone
-- officers) and its 21 active churches, with their addresses. The first placeholder churches (San Salvador, Santa Ana,
-- Sonsonate, San Miguel) had no records and are hidden. Each new church gets the four usual societies.
-- No people: El Salvador starts from zero.
do $$
declare v_nat uuid; v_zone uuid; v_church uuid; r record;
begin
  select id into v_nat from public.organizations where kind = 'national' and name = 'Administración Nacional El Salvador';
  if v_nat is null then raise exception 'El Salvador not found'; end if;
  update public.organizations set zone_officers = false where id = v_nat;
  -- zones with Finance's names
  update public.organizations set name = 'Zona Centro'    where parent_id = v_nat and kind = 'zone' and name = 'Zona Central';
  update public.organizations set name = 'Zona Occidente' where parent_id = v_nat and kind = 'zone' and name = 'Zona Occidental';
  update public.organizations set name = 'Zona Oriente'   where parent_id = v_nat and kind = 'zone' and name = 'Zona Oriental';
  -- placeholders not in Finance: hidden (they have no people or records)
  update public.organizations o set active = false
  where o.kind = 'church' and o.name in ('San Salvador','Santa Ana','Sonsonate','San Miguel')
    and o.parent_id in (select id from public.organizations where parent_id = v_nat)
    and not exists (select 1 from public.people pe where pe.church_id = o.id);
  update public.organizations s set active = false
  where s.kind in ('society','department') and s.parent_id in (select id from public.organizations where kind = 'church' and not active
      and parent_id in (select id from public.organizations where parent_id = v_nat));

  for r in select * from (values
    ('Zona Centro', 'Lirios del Norte', 'Lirios del Norte #4, Cuscatancingo', 'Cuscatancingo', 'San Salvador'),
    ('Zona Centro', 'Santa Rita', 'Calle A Mariona Pasaje 33, Ciudad Delgado', 'Ciudad Delgado', 'San Salvador'),
    ('Zona Centro', 'Segura', 'Cantón Segura, Aguilares', 'Aguilares', 'San Salvador'),
    ('Zona Centro', 'Soyapango', 'Calle a Tonacatepeque, Soyapango', 'Soyapango', 'San Salvador'),
    ('Zona Occidente', 'Aldea Bolaños', null, null, 'Santa Ana'),
    ('Zona Occidente', 'El Carrizal', 'El Carrizal, Nahuizalco', 'Nahuizalco', 'Sonsonate'),
    ('Zona Occidente', 'Juayúa', 'Pasaje A, Juayúa', 'Juayúa', 'Sonsonate'),
    ('Zona Occidente', 'La Planta', 'Calle a Sisimitepec', null, 'Sonsonate'),
    ('Zona Occidente', 'Nahuizalco', 'Ruta de las flores, Nahuizalco', 'Nahuizalco', 'Sonsonate'),
    ('Zona Occidente', 'San Ramón', 'San Ramón, Sonsonate', 'Sonsonate', 'Sonsonate'),
    ('Zona Oriente', 'Belén, Honduras', null, null, 'Honduras'),
    ('Zona Oriente', 'El Pedregal', 'Colonia El Pedregal, Usulután', 'Usulután', 'Usulután'),
    ('Zona Oriente', 'El Progreso, Jucuarán', 'Cantón El Progreso, Jucuarán', 'Jucuarán', 'Usulután'),
    ('Zona Oriente', 'El Progreso, San Miguel', null, null, 'San Miguel'),
    ('Zona Oriente', 'La Morita', 'Cantón La Morita, San Jorge', 'San Jorge', 'San Miguel'),
    ('Zona Oriente', 'Las Queseras', null, null, null),
    ('Zona Oriente', 'Las Torres, Honduras', null, null, 'Honduras'),
    ('Zona Oriente', 'Los Mangos', 'Comunidad Los Mangos, Cantón Tierra Blanca, Jiquilisco', 'Jiquilisco', 'Usulután'),
    ('Zona Oriente', 'Pimienta, Honduras', null, null, 'Honduras'),
    ('Zona Oriente', 'Puerto Parada', 'Santa Bárbara, Caserío Meléndez, C. a Puerto Parada 3', 'Usulután', 'Usulután'),
    ('Zona Oriente', 'Tierra Blanca', 'Cantón Tierra Blanca, Usulután', 'Usulután', 'Usulután')
  ) t(zone, church, address, city, state) loop
    select id into v_zone from public.organizations where parent_id = v_nat and kind = 'zone' and name = r.zone;
    if v_zone is null then
      insert into public.organizations(kind, name, parent_id) values ('zone', r.zone, v_nat) returning id into v_zone;
    end if;
    select id into v_church from public.organizations where kind = 'church' and name = r.church and parent_id in (select id from public.organizations where parent_id = v_nat);
    if v_church is null then
      insert into public.organizations(kind, name, parent_id, address, city, state) values ('church', r.church, v_zone, r.address, r.city, r.state) returning id into v_church;
      insert into public.organizations(kind, name, parent_id, subtype)
      select 'society', s.n, v_church, s.t from (values ('Sociedad Femenil','femenil'),('Sociedad Varonil','varonil'),
                                                        ('Sociedad Juvenil','juvenil'),('Sociedad Infantil','infantil')) s(n, t);
    else
      update public.organizations set parent_id = v_zone, address = r.address, city = r.city, state = r.state, active = true where id = v_church;
    end if;
  end loop;
  -- Soyapango's Departamento de Evangelismo, as in Finance
  select id into v_church from public.organizations where kind = 'church' and name = 'Soyapango' and parent_id in (select id from public.organizations where parent_id = v_nat);
  if not exists (select 1 from public.organizations where parent_id = v_church and kind = 'department' and name = 'Evangelismo') then
    insert into public.organizations(kind, name, parent_id) values ('department', 'Evangelismo', v_church);
  end if;
end $$;
