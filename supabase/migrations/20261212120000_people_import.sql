-- Import members from a spreadsheet: each row is checked and saved with the same rules as the member form.
-- A row that fails is reported and skipped; the others are saved. Families are found or created by name,
-- societies matched by name. People already in the church (same name and birth date) are skipped.
create or replace function public.people_import(p_church uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb; i int := 0; v_created int := 0; v_skipped int := 0; v_errors jsonb := '[]'; v_fam uuid; v_id uuid; v_soc text; v_org uuid; v_dup boolean;
begin
  if not private.can_manage(p_church) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'Send at most 500 rows at a time'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      select exists (select 1 from public.people pe where pe.church_id = p_church
        and lower(btrim(pe.first_name)) = lower(btrim(r ->> 'first_name')) and lower(btrim(pe.last_name)) = lower(btrim(r ->> 'last_name'))
        and (pe.birth_date is not distinct from nullif(r ->> 'birth_date', '')::date)) into v_dup;
      if v_dup then v_skipped := v_skipped + 1; v_errors := v_errors || jsonb_build_object('row', coalesce((r ->> '_row')::int, i), 'message', 'already'); continue; end if;
      v_fam := null;
      if coalesce(btrim(r ->> 'family'), '') <> '' then
        select id into v_fam from public.families where church_id = p_church and lower(name) = lower(btrim(r ->> 'family')) limit 1;
        if v_fam is null then insert into public.families(church_id, name) values (p_church, btrim(r ->> 'family')) returning id into v_fam; end if;
      end if;
      v_id := public.person_save((r - 'family' - 'societies' - '_row') || jsonb_build_object('church_id', p_church, 'family_id', v_fam, 'reason', 'Importado de una hoja de cálculo'));
      for v_soc in select btrim(x) from unnest(string_to_array(coalesce(r ->> 'societies', ''), ',')) x where btrim(x) <> '' loop
        select o.id into v_org from public.organizations o where o.parent_id = p_church and o.kind in ('society','department') and o.active
          and (lower(o.name) = lower(v_soc) or lower(o.subtype) = lower(v_soc) or lower(o.name) = lower('sociedad ' || v_soc)) limit 1;
        if v_org is not null then insert into public.memberships(person_id, organization_id) values (v_id, v_org) on conflict do nothing; end if;
      end loop;
      v_created := v_created + 1;
    exception when others then
      v_errors := v_errors || jsonb_build_object('row', coalesce((r ->> '_row')::int, i), 'message', sqlerrm);
    end;
  end loop;
  perform private.audit('import', 'organization', p_church, jsonb_build_object('created', v_created, 'skipped', v_skipped, 'failed', jsonb_array_length(v_errors) - v_skipped));
  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'errors', v_errors);
end $$;
revoke execute on function public.people_import(uuid, jsonb) from public, anon;
grant execute on function public.people_import(uuid, jsonb) to authenticated;
