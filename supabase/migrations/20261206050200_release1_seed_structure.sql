-- Release 1 — starting structure, copied by name from Finance (countries, zones, churches) plus the four societies of each church.
insert into public.allowed_domains(domain) values ('iddioakland.org'),('iddieua.org'),('iddisv.org');
insert into public.app_admins(email) values ('superuser@iddioakland.org');

do $$
declare v_int uuid; v_nat uuid; v_zone uuid; v_church uuid; r record; z record;
begin
  insert into public.organizations(kind, name) values ('international', 'Administración Internacional') returning id into v_int;
  for r in select * from (values ('Estados Unidos','USA'),('El Salvador','SV')) t(name, code) loop
    insert into public.organizations(kind, name, parent_id, country_code) values ('national', 'Administración Nacional ' || r.name, v_int, r.code) returning id into v_nat;
    for z in select * from (values
        ('USA','Zona Suroeste', array['Alameda','Anaheim','Bakersfield','La 94','Lodi','Madera','Oakland','Vallejo','Watsonville']),
        ('USA','Zona Noroeste', array['Everett','Pasco']),
        ('USA','Zona Este', array[]::text[]), ('USA','Zona Mediooeste', array[]::text[]), ('USA','Zona Sur', array[]::text[]),
        ('SV','Zona Central', array['San Salvador','Soyapango']),
        ('SV','Zona Occidental', array['Santa Ana','Sonsonate']),
        ('SV','Zona Oriental', array['San Miguel'])) t(code, zone, churches) where t.code = r.code loop
      insert into public.organizations(kind, name, parent_id) values ('zone', z.zone, v_nat) returning id into v_zone;
      for i in 1 .. coalesce(array_length(z.churches, 1), 0) loop
        insert into public.organizations(kind, name, parent_id, city) values ('church', z.churches[i], v_zone, z.churches[i]) returning id into v_church;
        insert into public.organizations(kind, name, parent_id, subtype)
        select 'society', s.n, v_church, s.t from (values ('Sociedad Femenil','femenil'),('Sociedad Varonil','varonil'),
                                                        ('Sociedad Juvenil','juvenil'),('Sociedad Infantil','infantil')) s(n, t);
      end loop;
    end loop;
  end loop;
end $$;
