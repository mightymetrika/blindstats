-- v59: authoring choices only. Never copy operational rows into Protocol history.
begin;
create function public.protocol_collection_names_v1(p_study_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or blindstats_collection.is_admin(p_study_id) is not true
     or blindstats_protocol.access_level(p_study_id,auth.uid()) is distinct from 'administrator'
     or not exists (
       select 1 from public.studies s where s.id=p_study_id
         and s.lifecycle='active' and s.file_protection='managed_at_rest_v1'
     ) then
    raise insufficient_privilege using message='Authoring choices unavailable.';
  end if;
  -- Deduplicate before limiting. Row 101 signals overflow to the server mapper.
  return (
    with latest as (
      select distinct on (v.instrument_id) v.definition->>'title' as title
      from blindstats_collection.instrument_versions v where v.study_id=p_study_id
      order by v.instrument_id,v.version desc
    ), labels(kind,label) as (
      select 'unit',u.unit_type from blindstats_collection.units u where u.study_id=p_study_id
      union all
      select 'occasion',o.label from blindstats_collection.occasions o where o.study_id=p_study_id
      union all
      select 'instrument',title from latest
    ), names as (
      select distinct kind, btrim(label) collate "C" as name
      from labels where btrim(label) <> '' and label !~ '[[:cntrl:]]'
    ), ranked as (
      select kind,name,row_number() over (partition by kind order by name) as pos from names
    )
    select jsonb_build_object(
      'unit',coalesce(jsonb_agg(name order by pos) filter (where kind='unit'),'[]'::jsonb),
      'occasion',coalesce(jsonb_agg(name order by pos) filter (where kind='occasion'),'[]'::jsonb),
      'instrument',coalesce(jsonb_agg(name order by pos) filter (where kind='instrument'),'[]'::jsonb)
    ) from ranked where pos<=101
  );
end;
$$;
revoke all on function public.protocol_collection_names_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.protocol_collection_names_v1(uuid) to authenticated;
commit;
