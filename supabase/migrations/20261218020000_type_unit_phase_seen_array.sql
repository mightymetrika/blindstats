-- Explicitly type the empty duplicate-check array. Preserve all existing grants.
begin;
create or replace function public.unit_phases_apply_v1(p_study_id uuid,p_units uuid[],p_phases jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 s uuid:=p_study_id; spec jsonb; choice record; latest integer; target uuid;
 src text; pid uuid; ver integer; tu text; amount numeric; starts date; ends date;
 added integer:=0; kept integer:=0; seen text[]:=array[]::text[]; token text;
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
commit;
