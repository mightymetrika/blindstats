-- v53: explicit JSONB initialization; no change to observation behavior or grants.
begin;
create or replace function blindstats_protocol.observations(s uuid) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb:='[]'::jsonb; t timestamptz; ref text;
begin
 select coalesce(jsonb_agg(jsonb_build_object('kind','team_member','label',coalesce(nullif(btrim(p.display_name),''),'Study member '||left(m.user_id::text,8))||' — current membership added','occurred_at',m.created_at,'source','study_memberships','reference',m.user_id::text) order by m.created_at,m.user_id),'[]') into result from public.study_memberships m left join public.profiles p on p.user_id=m.user_id where m.study_id=s;
 if exists(select 1 from public.study_capabilities where study_id=s and user_id=auth.uid() and capability in ('randomization.configure','randomization.review','randomization.assign','randomization.release','randomization.reveal')) then
  select activated_at,id::text into t,ref from blindstats_randomization.workflows where study_id=s order by activated_at,id limit 1;
  if found then result:=result||jsonb_build_array(jsonb_build_object('kind','assignment_activation','label','First random assignment plan activated','occurred_at',t,'source','randomization.workflows','reference',ref)); end if;
 end if;
 if blindstats_collection.is_admin(s) and exists(select 1 from public.studies where id=s and file_protection='managed_at_rest_v1') then
  select published_at,instrument_id::text||':'||version::text into t,ref from blindstats_collection.instrument_versions where study_id=s order by published_at,instrument_id,version limit 1;
  if found then result:=result||jsonb_build_array(jsonb_build_object('kind','instrument_publication','label','First instrument published','occurred_at',t,'source','collection.instrument_versions','reference',ref)); end if;
  select min(recorded_at) into t from blindstats_collection.responses where study_id=s;
  if t is not null then result:=result||jsonb_build_array(jsonb_build_object('kind','first_response','label','First response recorded in BlindStats','occurred_at',t,'source','collection.responses (earliest recorded_at)','reference',s::text)); end if;
 end if;
 return result;
end; $$;
commit;
