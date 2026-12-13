-- v54: bounded, read-only coordination projection; no new event storage.
begin;
create function public.get_study_activity_v1(p_study_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare
 actor uuid:=auth.uid();
 access_level text;
 can_protocol boolean;
 can_randomization boolean;
 can_collection boolean;
 result jsonb;
begin
 if actor is null or not public.is_study_member(p_study_id) then
  raise insufficient_privilege using message='Study unavailable';
 end if;
 -- Reuse the established isolated analyst restriction for ALL workflow
 -- summaries. Ordinary roster membership does not grant workflow visibility.
 access_level:=blindstats_protocol.access_level(p_study_id,actor);
 can_protocol:=access_level in ('administrator','editor','reader');
 can_randomization:=access_level<>'restricted' and exists (
  select 1 from unnest(array['randomization.configure','randomization.review','randomization.assign','randomization.release','randomization.reveal']) as caps(cap)
  where blindstats_randomization.allowed(p_study_id,actor,caps.cap)
 );
 can_collection:=access_level<>'restricted' and blindstats_collection.is_admin(p_study_id)
  and exists(select 1 from public.studies s where s.id=p_study_id and s.file_protection='managed_at_rest_v1');
 -- Project ONLY fixed kinds and authoritative timestamps. No actor/record IDs,
 -- names, draft content, reasons, instruments, allocations or response data.
 -- Current membership is an observation, not an immutable membership log.
 with activity as (
  select 'member_added'::text as kind,m.created_at as occurred_at from public.study_memberships m where m.study_id=p_study_id
  union all
  select 'protocol_committed',v.committed_at from blindstats_protocol.versions v where can_protocol and v.study_id=p_study_id
  union all
  select 'randomization_activated',w.activated_at from blindstats_randomization.workflows w where can_randomization and w.study_id=p_study_id
  union all
  select 'instrument_published',v.published_at from blindstats_collection.instrument_versions v where can_collection and v.study_id=p_study_id
 ), recent as (
  select kind,occurred_at from activity order by occurred_at desc,kind limit 20
 )
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'occurred_at',occurred_at) order by occurred_at desc,kind),'[]'::jsonb) into result from recent;
 return result;
end; $$;
revoke all on function public.get_study_activity_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_study_activity_v1(uuid) to authenticated;
commit;
