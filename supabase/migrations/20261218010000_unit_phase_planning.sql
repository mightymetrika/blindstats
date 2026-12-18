-- v61. Reuse Study-scoped Collection UUIDs and immutable Protocol versions.
begin;
create table blindstats_collection.local_phases (
 study_id uuid not null references public.studies(id), id uuid not null default gen_random_uuid(),
 name text not null check (name=btrim(name) and char_length(name) between 1 and 200 and name ~ '[^[:space:]]' and name !~ '[[:cntrl:]]'),
 time_unit text check (time_unit in ('Minutes','Hours','Days','Weeks','Months','Years')),
 suggested numeric check(suggested>0 and suggested<=1e12), check(suggested is null or time_unit is not null),
 created_by uuid not null, created_at timestamptz not null default clock_timestamp(),
 primary key(study_id,id), unique(study_id,name)
);

-- Each revision preserves the earlier plan, observations and recording time.
-- A source phase entry retains its identity across Protocol amendments.
create table blindstats_collection.phase_revisions (
 study_id uuid not null, unit_id uuid not null, phase_id uuid not null,
 source text not null check(source in ('local','protocol')), source_version integer,
 local_id uuid generated always as (case when source='local' then phase_id end) stored,
 revision integer not null check(revision>0),
 time_unit text check(time_unit in ('Minutes','Hours','Days','Weeks','Months','Years')),
 duration numeric check(duration>0 and duration<=1e12), check(duration is null or time_unit is not null),
 planned_start date, planned_end date, actual_start date, actual_end date,
 removed boolean not null default false,
 action text not null check(action in ('apply','plan','actual','remove','restore')),
 reason text check(char_length(reason) between 1 and 500 and reason ~ '[^[:space:]]'),
 recorded_at timestamptz not null default clock_timestamp(), recorded_by uuid not null,
 primary key(study_id,unit_id,source,phase_id,revision),
 foreign key(study_id,unit_id) references blindstats_collection.units(study_id,id),
 foreign key(study_id,local_id) references blindstats_collection.local_phases(study_id,id),
 foreign key(study_id,source_version) references blindstats_protocol.versions(study_id,version),
 check((source='protocol')=(source_version is not null)),
 check(planned_start<=planned_end), check(actual_start<=actual_end),
 check(actual_end is null or actual_start is not null),
 check(not removed or (actual_start is null and actual_end is null))
);
alter table blindstats_collection.local_phases enable row level security;
alter table blindstats_collection.phase_revisions enable row level security;
revoke all on blindstats_collection.local_phases,blindstats_collection.phase_revisions from public,anon,authenticated,service_role;
create trigger immutable_phase before update or delete on blindstats_collection.local_phases
 for each row execute function blindstats_collection.immutable();
create trigger immutable_phase_revision before update or delete on blindstats_collection.phase_revisions
 for each row execute function blindstats_collection.immutable();

-- Require the ordinary workspace gate AND the original Study creator.
create function blindstats_collection.phase_access(s uuid) returns boolean
language sql stable set search_path='' as $$
 select auth.uid() is not null and blindstats_collection.is_admin(s)
 and blindstats_protocol.access_level(s,auth.uid())='administrator'
 and exists(select 1 from public.studies where id=s and created_by=auth.uid() and file_protection='managed_at_rest_v1')
$$;
create function blindstats_collection.phase_write_access(s uuid) returns void
language plpgsql set search_path='' as $$
begin
 if blindstats_collection.phase_access(s) is not true then raise insufficient_privilege; end if;
 perform blindstats_protocol.require_access(s,'administrator',true);
 perform blindstats_collection.assert_access(s,true);
 if blindstats_collection.phase_access(s) is not true then raise insufficient_privilege; end if;
end; $$;

-- Narrow projection only. No draft, free text descriptions, extras, assignment,
-- outcome or investigator fields. A missing duration is never inferred.
create function blindstats_collection.phase_choices(s uuid, v integer)
returns table(source text,phase_id uuid,source_version integer,name text,rule jsonb,position_index bigint)
language sql stable set search_path='' as $$
 select 'protocol'::text,(r.obj->>'id')::uuid,p.version,btrim(r.obj->>'name'),
  jsonb_strip_nulls(jsonb_build_object('unit',r.obj#>'{values,durationUnit}',
   'fixed',r.obj#>'{values,duration}','min',r.obj#>'{values,minimum}',
   'max',r.obj#>'{values,maximum}','suggested',r.obj#>'{values,plannedDefault}')),r.ord
 from blindstats_protocol.versions p
 cross join lateral jsonb_array_elements(p.content#>'{design,records}') with ordinality r(obj,ord)
 where p.study_id=s and p.version=v and p.content#>>'{design,status}'='specified'
 and r.obj->>'kind'='phase' and r.obj->>'name' ~ '[^[:space:]]' and r.obj->>'name' !~ '[[:cntrl:]]'
 union all
 select 'local',l.id,null,l.name,jsonb_strip_nulls(jsonb_build_object('unit',l.time_unit,'suggested',l.suggested)),0::bigint
 from blindstats_collection.local_phases l where l.study_id=s
$$;
create function blindstats_collection.phase_date(d text) returns date language plpgsql stable set search_path='' as $$
begin
 if d is null then return null; end if;
 if d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or left(d,4)='0000' then raise invalid_parameter_value; end if;
 return d::date;
end; $$;
create function blindstats_collection.phase_number(n jsonb) returns numeric language plpgsql immutable set search_path='' as $$
begin
 if n='null'::jsonb then return null; end if;
 if jsonb_typeof(n) is distinct from 'number' or (n::text)::numeric<=0 or (n::text)::numeric>1e12
 then raise invalid_parameter_value; end if;
 return (n::text)::numeric;
end; $$;
revoke all on function blindstats_collection.phase_access(uuid),blindstats_collection.phase_write_access(uuid),
 blindstats_collection.phase_choices(uuid,integer),blindstats_collection.phase_date(text),
 blindstats_collection.phase_number(jsonb) from public,anon,authenticated,service_role;

-- One atomic request, explicit units only. No replacement of an existing plan.
create function public.unit_phases_apply_v1(p_study_id uuid,p_units uuid[],p_phases jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 s uuid:=p_study_id; spec jsonb; choice record; latest integer; target uuid;
 src text; pid uuid; ver integer; tu text; amount numeric; starts date; ends date;
 added integer:=0; kept integer:=0; seen text[]:='{}'; token text;
begin
 perform blindstats_collection.phase_write_access(s);
 if p_units is null or array_ndims(p_units) is distinct from 1 or cardinality(p_units) not between 1 and 50
 or (select count(*) from blindstats_collection.units where study_id=s and id=any(p_units))<>cardinality(p_units)
 or jsonb_typeof(p_phases) is distinct from 'array' or octet_length(p_phases::text)>65536 then raise invalid_parameter_value; end if;
 if jsonb_array_length(p_phases) not between 1 and 100 or jsonb_array_length(p_phases)*cardinality(p_units)>500 then
  raise invalid_parameter_value; end if;
 select max(version) into latest from blindstats_protocol.versions where study_id=s;
 for spec in select value from jsonb_array_elements(p_phases) loop
  if jsonb_typeof(spec) is distinct from 'object' or not (spec ?& array['source','unit','duration','start','end'])
   or jsonb_typeof(spec->'unit') not in ('string','null')
   or spec->>'unit' not in ('Minutes','Hours','Days','Weeks','Months','Years') then raise invalid_parameter_value; end if;
  src:=spec->>'source'; tu:=spec->>'unit'; amount:=blindstats_collection.phase_number(spec->'duration');
  starts:=blindstats_collection.phase_date(spec->>'start'); ends:=blindstats_collection.phase_date(spec->>'end');
  if starts>ends then raise invalid_parameter_value; end if;
  if src='new' then
   if spec-array['source','name','unit','duration','start','end','suggested']<>'{}'::jsonb
    or jsonb_typeof(spec->'name') is distinct from 'string'
    or (select count(*) from blindstats_collection.local_phases where study_id=s)>=100 then raise invalid_parameter_value; end if;
   perform blindstats_collection.charge(s,spec);
   insert into blindstats_collection.local_phases(study_id,name,time_unit,suggested,created_by)
    values(s,btrim(spec->>'name'),tu,blindstats_collection.phase_number(spec->'suggested'),auth.uid()) returning id into pid;
   src:='local'; ver:=null;
  else
   if src is null or src not in ('protocol','local') or spec-array['source','id','version','unit','duration','start','end']<>'{}'::jsonb
     or not (spec ?& array['id','version']) then raise invalid_parameter_value; end if;
   pid:=(spec->>'id')::uuid;
   select c.* into choice from blindstats_collection.phase_choices(s,latest) c where c.source=src and c.phase_id=pid;
   if not found or spec->'version' is distinct from coalesce(to_jsonb(choice.source_version),'null'::jsonb)
    or (choice.rule->>'unit' is not null and choice.rule->>'unit' is distinct from tu) then
    raise serialization_failure using message='The source phase changed. Refresh and review the plan.'; end if;
   ver:=choice.source_version;
  end if;
  token:=src||pid::text;
  if token=any(seen) then raise invalid_parameter_value; end if;
  seen:=array_append(seen,token);
  foreach target in array p_units loop
   if exists(select 1 from blindstats_collection.phase_revisions r where r.study_id=s and r.unit_id=target and r.source=src and r.phase_id=pid) then
    kept:=kept+1; continue;
   end if;
   perform blindstats_collection.charge(s,spec);
   insert into blindstats_collection.phase_revisions(study_id,unit_id,source,phase_id,source_version,revision,time_unit,duration,planned_start,planned_end,action,recorded_by)
    values(s,target,src,pid,ver,1,tu,amount,starts,ends,'apply',auth.uid());
   added:=added+1;
  end loop;
 end loop;
 return jsonb_build_object('added',added,'kept',kept);
end; $$;

-- A plan edit never updates observations. Corrections retain all evidence.
create function public.unit_phase_change_v1(p_study_id uuid,p_unit_id uuid,p_source text,p_phase_id uuid,
 p_revision integer,p_action text,p_data jsonb,p_reason text default null)
returns integer language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 prev blindstats_collection.phase_revisions%rowtype;
 tu text; d numeric; ps date; pe date; a date; b date; retired boolean; why text:=nullif(btrim(p_reason),'');
begin
 perform blindstats_collection.phase_write_access(p_study_id);
 select * into prev from blindstats_collection.phase_revisions where study_id=p_study_id and unit_id=p_unit_id
  and source=p_source and phase_id=p_phase_id order by revision desc limit 1;
 if not found or prev.revision is distinct from p_revision then raise serialization_failure; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or p_action is null or p_action not in ('plan','actual','remove','restore')
  or prev.removed<>(p_action='restore') then raise invalid_parameter_value; end if;
 tu:=prev.time_unit; d:=prev.duration; ps:=prev.planned_start; pe:=prev.planned_end; a:=prev.actual_start; b:=prev.actual_end; retired:=prev.removed;
 if p_action='plan' then
  if p_data-array['unit','duration','start','end']<>'{}'::jsonb or not(p_data ?& array['duration','start','end']) then raise invalid_parameter_value; end if;
  if p_data ? 'unit' then
   if prev.time_unit is not null and prev.time_unit is distinct from p_data->>'unit' then raise invalid_parameter_value; end if;
   tu:=p_data->>'unit';
  end if;
  d:=blindstats_collection.phase_number(p_data->'duration');
  ps:=blindstats_collection.phase_date(p_data->>'start'); pe:=blindstats_collection.phase_date(p_data->>'end');
  if ps>pe then raise invalid_parameter_value; end if;
 elsif p_action='actual' then
  if p_data-array['start','end']<>'{}'::jsonb or not(p_data ?& array['start','end']) then raise invalid_parameter_value; end if;
  a:=blindstats_collection.phase_date(p_data->>'start'); b:=blindstats_collection.phase_date(p_data->>'end');
  if (a is null and b is not null) or a>b or a>current_date or b>current_date then raise invalid_parameter_value; end if;
  if ((prev.actual_start is not null and a is distinct from prev.actual_start)
     or (prev.actual_end is not null and b is distinct from prev.actual_end)) and why is null then raise invalid_parameter_value; end if;
 else
  if p_data<>'{}'::jsonb or a is not null or why is null then raise invalid_parameter_value; end if;
  retired:=p_action='remove';
 end if;
 if row(tu,d,ps,pe,a,b,retired) is not distinct from row(prev.time_unit,prev.duration,prev.planned_start,prev.planned_end,prev.actual_start,prev.actual_end,prev.removed)
 then raise invalid_parameter_value; end if;
 if char_length(why)>500 then raise invalid_parameter_value; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_data,why));
 insert into blindstats_collection.phase_revisions(study_id,unit_id,source,phase_id,source_version,revision,time_unit,duration,
 planned_start,planned_end,actual_start,actual_end,removed,action,reason,recorded_by)
 values(p_study_id,p_unit_id,p_source,p_phase_id,prev.source_version,p_revision+1,tu,d,ps,pe,a,b,retired,p_action,why,auth.uid());
 return p_revision+1;
end; $$;

create function public.unit_phase_history_v1(p_study_id uuid,p_unit_id uuid,p_source text,p_phase_id uuid,p_before integer default null)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
begin
 if blindstats_collection.phase_access(p_study_id) is not true then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(t) order by t.revision desc),'[]'::jsonb) from (
  select revision,action,reason,time_unit,duration,planned_start,planned_end,actual_start,actual_end,recorded_at
  from blindstats_collection.phase_revisions where study_id=p_study_id and unit_id=p_unit_id and source=p_source
   and phase_id=p_phase_id and (p_before is null or revision<p_before) order by revision desc limit 25
 ) t);
end; $$;

-- Preserve v1 for existing clients and administrators outside the narrower
-- phase scope. Compute all totals and apply filters before paging.
create function public.research_units_overview_v2(
 p_study_id uuid,p_query text default '',p_progress text default 'all',p_offset integer default 0,
 p_unit_id uuid default null,p_task_offset integer default 0,p_phase text default 'all',p_parent uuid default null,
 p_type text default '',p_focus text default ''
) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb; latest integer; active boolean;
begin
 if blindstats_collection.phase_access(p_study_id) is not true then
  return public.research_units_overview_v1(p_study_id,p_query,p_progress,p_offset,p_unit_id,p_task_offset);
 end if;
 if p_focus is null or (p_focus<>'' and p_focus !~ '^(local|[1-9][0-9]{0,2}):[0-9a-f-]{36}$') or p_phase is null or p_phase not in ('all','none','planned','open','ended','undated')
  or p_type is null or char_length(p_type)>80 or p_query is null or char_length(p_query)>128 or p_progress is null
  or p_progress not in ('all','unscheduled','unrecorded','recorded') or p_offset is null or p_offset<0
  or p_task_offset is null or p_task_offset<0 then raise invalid_parameter_value; end if;
 select max(version) into latest from blindstats_protocol.versions where study_id=p_study_id;
 select lifecycle='active' into active from public.studies where id=p_study_id;
 with current_phases as (
  select distinct on (unit_id,source,phase_id) unit_id,source,phase_id,revision,source_version,time_unit,
   duration,planned_start,planned_end,actual_start,actual_end,removed,recorded_at
  from blindstats_collection.phase_revisions where study_id=p_study_id
  order by unit_id,source,phase_id,revision desc
 ), focused as (
  select h.* from current_phases h where not removed and
    (p_focus='' or coalesce(source_version::text,'local')||':'||phase_id::text=p_focus)
 ), catalog as (
  select distinct source,phase_id,source_version from current_phases
 ), labels as materialized (
  select c.source,c.phase_id,c.source_version,c.name,c.position_index,c.rule
  from (select distinct source_version from catalog) v
  cross join lateral blindstats_collection.phase_choices(p_study_id,v.source_version) c
  where (c.source='local')=(v.source_version is null)
 ), phase_totals as (
  select unit_id,count(*) as plans,
   count(*) filter(where actual_start is not null and actual_end is null) as open_count,
   count(*) filter(where actual_end is not null) as ended,
   count(*) filter(where planned_start is null and planned_end is null) as undated
  from focused group by unit_id
 ), task_counts as (
  select t.unit_id,count(*) as scheduled_count,
   count(*) filter(where exists(select 1 from blindstats_collection.responses r where (r.study_id,r.task_id)=(t.study_id,t.id))) as recorded_count
  from blindstats_collection.tasks t where t.study_id=p_study_id group by t.unit_id
 ), units as (
  select u.id,u.research_id,u.unit_type,u.parent_id,p.research_id as parent_research_id,u.created_at,
   coalesce(c.scheduled_count,0) as scheduled_count,coalesce(c.recorded_count,0) as recorded_count,
   coalesce(f.plans,0) as plans,coalesce(f.open_count,0) as open_count,coalesce(f.ended,0) as ended,coalesce(f.undated,0) as undated
  from blindstats_collection.units u left join blindstats_collection.units p on (p.study_id,p.id)=(u.study_id,u.parent_id)
  left join task_counts c on c.unit_id=u.id left join phase_totals f on f.unit_id=u.id where u.study_id=p_study_id
 ), filtered as (
  select * from units u where (strpos(lower(u.research_id),lower(btrim(p_query)))>0 or strpos(lower(u.unit_type),lower(btrim(p_query)))>0)
  and (p_parent is null or u.parent_id=p_parent) and (p_type='' or u.unit_type=p_type)
  and (p_focus='' or plans>0 or p_phase='none')
  and (p_phase='all' or (p_phase='none' and plans=0) or (p_phase='planned' and plans>0)
   or (p_phase='open' and open_count>0) or (p_phase='ended' and ended>0) or (p_phase='undated' and undated>0))
  and (p_progress='all' or (p_progress='unscheduled' and u.scheduled_count=0)
   or (p_progress='unrecorded' and u.recorded_count<u.scheduled_count)
   or (p_progress='recorded' and u.scheduled_count>0 and u.recorded_count=u.scheduled_count))
 ), page as (
  select f.*,
   (select jsonb_build_object('start',h.planned_start,'end',h.planned_end,'duration',h.duration,'unit',h.time_unit,
     'actualStart',h.actual_start,'actualEnd',h.actual_end) from focused h where p_focus<>'' and h.unit_id=f.id) as focus,
   array(select c.name from focused h join labels c
   on c.phase_id=h.phase_id and c.source=h.source and c.source_version is not distinct from h.source_version
   where h.unit_id=f.id and h.actual_start is not null and h.actual_end is null
   order by h.actual_start,c.name,h.phase_id) as open_names
  from (select * from filtered order by research_id,id limit 50 offset p_offset) f
 ),
 detail_tasks as (
  select t.id,o.label as occasion,v.definition->>'title' as title,t.instrument_version,
   coalesce((select max(r.revision) from blindstats_collection.responses r where (r.study_id,r.task_id)=(t.study_id,t.id)),0) as revision,t.created_at
  from blindstats_collection.tasks t
  join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id)
  join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version)
  where t.study_id=p_study_id and t.unit_id=p_unit_id order by t.created_at,t.id limit 50 offset p_task_offset
 ), selected_phases as (
  select h.*,c.name,c.rule,c.position_index from current_phases h
  join labels c on c.phase_id=h.phase_id and c.source=h.source and c.source_version is not distinct from h.source_version
  where h.unit_id=p_unit_id
 )
 select jsonb_build_object(
  'totals',(select jsonb_build_object('units',count(*),'scheduled',coalesce(sum(scheduled_count),0),'recorded',coalesce(sum(recorded_count),0)) from units),
  'matched',(select count(*) from filtered),
  'units',coalesce((select jsonb_agg(to_jsonb(p) order by p.research_id,p.id) from page p),'[]'::jsonb),
  'selected',(select to_jsonb(u) from units u where u.id=p_unit_id),
  'tasks',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at,t.id) from detail_tasks t),'[]'::jsonb),
  'phases',jsonb_build_object(
    'version',latest,
    'parentName',(select research_id from units where id=p_parent),
    'types',(select coalesce(jsonb_agg(t.unit_type),'[]'::jsonb) from (select distinct unit_type from units order by unit_type limit 100) t),
    'catalog',coalesce((select jsonb_agg(jsonb_build_object('key',coalesce(l.source_version::text,'local')||':'||l.phase_id::text,
       'name',l.name,'version',l.source_version,'position',l.position_index) order by l.source_version desc nulls last,l.position_index,l.name)
       from labels l join catalog k on k.source=l.source and k.phase_id=l.phase_id and k.source_version is not distinct from l.source_version),'[]'::jsonb),
    'withPlans',(select count(distinct unit_id) from current_phases where not removed),
    'withOpen',(select count(distinct unit_id) from current_phases where actual_start is not null and actual_end is null),
    'withEnds',(select count(distinct unit_id) from current_phases where actual_end is not null),
    'choices',case when active then coalesce((select jsonb_agg(to_jsonb(c) order by c.source desc,c.position_index,c.name,c.phase_id)
      from blindstats_collection.phase_choices(p_study_id,latest) c),'[]'::jsonb) else '[]'::jsonb end,
    'entries',coalesce((select jsonb_agg(to_jsonb(e) order by e.removed,e.planned_start,e.source desc,e.position_index,e.name,e.phase_id)
      from selected_phases e),'[]'::jsonb)
  )) into result;
 return result;
end; $$;
revoke all on function public.research_units_overview_v2(uuid,text,text,integer,uuid,integer,text,uuid,text,text),
 public.unit_phases_apply_v1(uuid,uuid[],jsonb),
 public.unit_phase_change_v1(uuid,uuid,text,uuid,integer,text,jsonb,text),
 public.unit_phase_history_v1(uuid,uuid,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.research_units_overview_v2(uuid,text,text,integer,uuid,integer,text,uuid,text,text),
 public.unit_phases_apply_v1(uuid,uuid[],jsonb),
 public.unit_phase_change_v1(uuid,uuid,text,uuid,integer,text,jsonb,text),
 public.unit_phase_history_v1(uuid,uuid,text,uuid,integer) to authenticated;
commit;
