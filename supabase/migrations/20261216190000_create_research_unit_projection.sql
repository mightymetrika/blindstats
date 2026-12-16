-- v58 implementation 01: read-only Study unit projection over existing Collection records.
begin;
create function public.research_units_overview_v1(
 p_study_id uuid, p_query text default '', p_progress text default 'all',
 p_offset integer default 0, p_unit_id uuid default null, p_task_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb;
begin
 if auth.uid() is null or not blindstats_collection.is_admin(p_study_id)
 or blindstats_protocol.access_level(p_study_id,auth.uid()) is distinct from 'administrator'
 or not exists(select 1 from public.studies s where s.id=p_study_id and s.file_protection='managed_at_rest_v1') then
  raise insufficient_privilege using message='Research units unavailable.';
 end if;
 if p_query is null or char_length(p_query)>128 or p_progress is null
 or p_progress not in ('all','unscheduled','unrecorded','recorded')
 or p_offset is null or p_offset<0 or p_task_offset is null or p_task_offset<0 then
  raise invalid_parameter_value using message='Invalid research unit filters.';
 end if;
 -- Count tasks, not response revisions. Do not return answers, missing reasons,
 -- allocations, actors, eligibility decisions, or confidential response content.
 with task_counts as (
  select t.unit_id,count(*) as scheduled_count,
   count(*) filter(where exists(select 1 from blindstats_collection.responses r where (r.study_id,r.task_id)=(t.study_id,t.id))) as recorded_count
  from blindstats_collection.tasks t where t.study_id=p_study_id group by t.unit_id
 ), units as (
  select u.id,u.research_id,u.unit_type,u.parent_id,p.research_id as parent_research_id,u.created_at,
   coalesce(c.scheduled_count,0) as scheduled_count,coalesce(c.recorded_count,0) as recorded_count
  from blindstats_collection.units u left join blindstats_collection.units p on (p.study_id,p.id)=(u.study_id,u.parent_id)
  left join task_counts c on c.unit_id=u.id where u.study_id=p_study_id
 ), filtered as (
  select * from units u where (strpos(lower(u.research_id),lower(btrim(p_query)))>0 or strpos(lower(u.unit_type),lower(btrim(p_query)))>0)
  and (p_progress='all' or (p_progress='unscheduled' and u.scheduled_count=0)
   or (p_progress='unrecorded' and u.recorded_count<u.scheduled_count)
   or (p_progress='recorded' and u.scheduled_count>0 and u.recorded_count=u.scheduled_count))
 ), page as (select * from filtered order by research_id,id limit 50 offset p_offset),
 detail_tasks as (
  select t.id,o.label as occasion,v.definition->>'title' as title,t.instrument_version,
   coalesce((select max(r.revision) from blindstats_collection.responses r where (r.study_id,r.task_id)=(t.study_id,t.id)),0) as revision,t.created_at
  from blindstats_collection.tasks t
  join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id)
  join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version)
  where t.study_id=p_study_id and t.unit_id=p_unit_id order by t.created_at,t.id limit 50 offset p_task_offset
 )
 select jsonb_build_object(
  'totals',(select jsonb_build_object('units',count(*),'scheduled',coalesce(sum(scheduled_count),0),'recorded',coalesce(sum(recorded_count),0)) from units),
  'matched',(select count(*) from filtered),
  'units',coalesce((select jsonb_agg(to_jsonb(p) order by p.research_id,p.id) from page p),'[]'::jsonb),
  'selected',(select to_jsonb(u) from units u where u.id=p_unit_id),
  'tasks',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at,t.id) from detail_tasks t),'[]'::jsonb)
 ) into result;
 return result;
end; $$;
revoke all on function public.research_units_overview_v1(uuid,text,text,integer,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.research_units_overview_v1(uuid,text,text,integer,uuid,integer) to authenticated;
commit;
