-- v50.1: exact Study-scoped research unit selection. Retain v1 RPCs for existing clients.
begin;
create function public.collection_search_units_v1(p_study_id uuid,p_query text default '',p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 if p_query is null or char_length(p_query)>128 or p_offset is null or p_offset<0 then raise exception 'Invalid research unit search.'; end if;
 -- Literal, case-insensitive substring search; wildcard characters are not patterns.
 select jsonb_agg(to_jsonb(q) order by q.research_id,q.id) into result from (
  select id,research_id,unit_type,parent_id from blindstats_collection.units
  where study_id=p_study_id and (p_query='' or strpos(lower(research_id),lower(p_query))>0)
  order by research_id,id limit 51 offset p_offset
 ) q;
 return coalesce(result,'[]'::jsonb);
end; $$;
-- Keep the existing export semantics, locks, bounds, and assignment firewall.
create function public.collection_export_v2(p_study_id uuid,p_instrument_id uuid,p_version integer,p_occasion_id uuid default null,p_research_ids text[] default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d jsonb; result jsonb; total bigint; bytes bigint; link blindstats_collection.assignment_links%rowtype;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select definition into d from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=p_version;
 if not found then raise exception 'Instrument version not found.'; end if;
 if p_research_ids is not null then
  if cardinality(p_research_ids) not between 1 and 1000 or array_ndims(p_research_ids) is distinct from 1
   or exists(select 1 from unnest(p_research_ids) as x(id) where id is null or id !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$')
   or (select count(distinct id) from unnest(p_research_ids) as x(id))<>cardinality(p_research_ids) then
   raise exception 'Select 1 to 1,000 distinct valid research IDs, or omit the filter.';
  end if;
 end if;
 if p_occasion_id is not null and not exists(select 1 from blindstats_collection.occasions where study_id=p_study_id and id=p_occasion_id) then raise exception 'Collection occasion not found.'; end if;
 -- Serialize against collection writes (also for archived reads), so count
 -- and snapshot cannot disagree under READ COMMITTED.
 perform 1 from public.studies where id=p_study_id for share;
 if p_research_ids is not null then
  if (select count(*) from blindstats_collection.units where study_id=p_study_id and research_id=any(p_research_ids))<>cardinality(p_research_ids) then
   raise exception 'One or more selected research units are unavailable in this Study.';
  end if;
  select array_agg(id order by id) into p_research_ids from unnest(p_research_ids) as x(id);
 end if;
 select * into link from blindstats_collection.assignment_links where study_id=p_study_id;
 with export_rows as materialized (
 select t.id as task_id,u.research_id,u.unit_type,parent.research_id as parent_research_id,o.id as occasion_id,o.label as occasion,
 coalesce(r.revision,0) as revision,r.answers,r.recorded_at,
 case when link.workflow_id is not null and u.parent_id is null and u.unit_type=link.unit_type then u.research_id
      when link.workflow_id is not null and parent.parent_id is null and parent.unit_type=link.unit_type then parent.research_id
      else null end as assignment_unit_research_id
 from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id)
 left join blindstats_collection.units parent on (parent.study_id,parent.id)=(u.study_id,u.parent_id)
 join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id)
 left join lateral (select revision,answers,recorded_at from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id order by revision desc limit 1) r on true
 where t.study_id=p_study_id and t.instrument_id=p_instrument_id and t.instrument_version=p_version and (p_occasion_id is null or t.occasion_id=p_occasion_id) and (p_research_ids is null or u.research_id=any(p_research_ids))
 order by u.research_id,o.label,t.id limit 1001
 ), sizes as (select count(*) as n,coalesce(sum(octet_length((case when link.workflow_id is null then to_jsonb(export_rows)-'assignment_unit_research_id' else to_jsonb(export_rows) end)::text)),0) as b from export_rows)
 select n,b,case when n<=1000 and b<=8388608 then (select jsonb_agg(case when link.workflow_id is null then to_jsonb(export_rows)-'assignment_unit_research_id' else to_jsonb(export_rows) end order by research_id,occasion,task_id) from export_rows) end into total,bytes,result from sizes;
 if total>1000 or bytes>8388608 then raise exception 'Export exceeds 1,000 assessments or 8 MiB. Choose one collection occasion or fewer research units.'; end if;
 return jsonb_build_object('schemaVersion',1,'study_id',p_study_id,'instrument_id',p_instrument_id,'instrument_version',p_version,'occasion_id',p_occasion_id,'research_ids',p_research_ids,'definition',d,'rows',coalesce(result,'[]'::jsonb),'exported_at',clock_timestamp()) || case when link.workflow_id is null then '{}'::jsonb else jsonb_build_object('assignment_workflow_id',link.workflow_id) end;
end; $$;
revoke all on function public.collection_search_units_v1(uuid,text,integer),public.collection_export_v2(uuid,uuid,integer,uuid,text[]) from public,anon,authenticated,service_role;
grant execute on function public.collection_search_units_v1(uuid,text,integer),public.collection_export_v2(uuid,uuid,integer,uuid,text[]) to authenticated;
commit;
