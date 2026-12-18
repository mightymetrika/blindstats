-- Optional occasion timing. Existing content and committed versions remain unchanged.
begin;
create or replace function blindstats_protocol.validate_content_v2(d jsonb) returns void language plpgsql stable set search_path='' as $$
declare sections constant jsonb := '{"background":["rationale"],"questions":["questions","hypotheses"],"design":["design"],"population":["population","recruitment","sample"],"team":["roles"],"assignment":["plan"],"collection":["outcomes","instruments","occasions"],"blinding":["strategy"],"analysis":["approach","decisions"],"ethics":["governance"],"reporting":["reporting"]}'::jsonb;
 specs constant jsonb := '{"reference":{"section":"background","label":"Literature reference","fields":{"citation":{"label":"Citation","type":"text"},"url":{"label":"DOI or URL","type":"text"}}},"question":{"section":"questions","label":"Research question","fields":{"classification":{"label":"Classification","type":"tags"},"question":{"label":"Question","type":"text"},"designs":{"label":"Design components","type":"refs","targets":["design"]}}},"hypothesis":{"section":"questions","label":"Hypothesis","fields":{"questions":{"label":"Research questions","type":"refs","targets":["question"]},"hypothesis":{"label":"Hypothesis","type":"text"},"classification":{"label":"Classification","type":"tags"}}},"design":{"section":"design","label":"Design component","fields":{"classification":{"label":"Design tags","type":"tags"},"setting":{"label":"Setting","type":"text"},"units":{"label":"Research units","type":"refs","targets":["unit"]},"conditions":{"label":"Conditions or groups","type":"refs","targets":["condition"]},"exposures":{"label":"Interventions or exposures","type":"refs","targets":["exposure"]},"phases":{"label":"Study phases","type":"refs","targets":["phase"]}}},"unit":{"section":"design","label":"Research unit","fields":{"parent":{"label":"Higher-level units","type":"refs","targets":["unit"]},"description":{"label":"Description","type":"text"}}},"condition":{"section":"design","label":"Condition or group","fields":{"description":{"label":"Description","type":"text"},"exposures":{"label":"Interventions or exposures","type":"refs","targets":["exposure"]}}},"exposure":{"section":"design","label":"Intervention or exposure","fields":{"description":{"label":"Description","type":"text"}}},"phase":{"section":"design","label":"Study phase","fields":{"description":{"label":"Timing or description","type":"text"},"durationMode":{"label":"Duration specification","type":"choice","options":["Fixed","Range","Minimum only","Maximum only"]},"durationUnit":{"label":"Time unit","type":"choice","options":["Minutes","Hours","Days","Weeks","Months","Years"]},"duration":{"label":"Fixed duration","type":"number"},"minimum":{"label":"Minimum duration","type":"number"},"maximum":{"label":"Maximum duration","type":"number"},"plannedDefault":{"label":"Planned default","type":"number"}}},"population":{"section":"population","label":"Population or cohort","fields":{"units":{"label":"Research units","type":"refs","targets":["unit"]},"description":{"label":"Population description","type":"text"},"inclusion":{"label":"Inclusion criteria","type":"text"},"exclusion":{"label":"Exclusion criteria","type":"text"},"start":{"label":"Recruitment start","type":"date"},"end":{"label":"Recruitment end","type":"date"},"designs":{"label":"Design components","type":"refs","targets":["design"]}}},"sample":{"section":"population","label":"Sample size target","fields":{"population":{"label":"Population","type":"refs","targets":["population"]},"unit":{"label":"Unit type","type":"refs","targets":["unit"]},"target":{"label":"Target sample size","type":"number"},"rationale":{"label":"Sample size rationale","type":"text"}}},"member":{"section":"team","label":"Planned team member","fields":{"roles":{"label":"Research roles","type":"tags"},"responsibilities":{"label":"Responsibilities","type":"text"},"contact":{"label":"Contact or username","type":"text"},"account":{"label":"Linked Study member","type":"account"}}},"assignment":{"section":"assignment","label":"Assignment plan","fields":{"purpose":{"label":"Purpose","type":"text"},"units":{"label":"Assignment units","type":"refs","targets":["unit"]},"destinations":{"label":"Destinations","type":"refs","targets":["condition","member"]},"otherDestinations":{"label":"Other destinations","type":"text"},"method":{"label":"Assignment method","type":"tags"},"ratio":{"label":"Allocation ratio","type":"text"},"strata":{"label":"Stratification variables and rules","type":"text"},"designs":{"label":"Design components","type":"refs","targets":["design"]}}},"stratum":{"section":"assignment","label":"Assignment stratum","fields":{"plans":{"label":"Assignment plans","type":"refs","targets":["assignment"]},"capacity":{"label":"Capacity","type":"number"},"criteria":{"label":"Stratum definition","type":"text"},"allocation":{"label":"Allocation targets","type":"text"}}},"variable":{"section":"collection","label":"Research variable","fields":{"classification":{"label":"Classification","type":"tags"},"units":{"label":"Research units","type":"refs","targets":["unit"]},"definition":{"label":"Definition","type":"text"},"scale":{"label":"Scale or coding","type":"text"}}},"outcome":{"section":"collection","label":"Outcome","fields":{"priority":{"label":"Outcome priority","type":"choice","options":["Primary","Secondary","Other"]},"variables":{"label":"Variables","type":"refs","targets":["variable"]},"units":{"label":"Research units","type":"refs","targets":["unit"]},"definition":{"label":"Outcome definition","type":"text"},"designs":{"label":"Design components","type":"refs","targets":["design"]}}},"instrument":{"section":"collection","label":"Instrument","fields":{"description":{"label":"Description","type":"text"},"version":{"label":"Instrument version or external reference","type":"text"},"scoring":{"label":"Scoring procedure","type":"text"}}},"occasion":{"section":"collection","label":"Assessment occasion","fields":{"phases":{"label":"Study phases","type":"refs","targets":["phase"]},"timing":{"label":"Timing","type":"text"},"assessmentAnchor":{"label":"Schedule from","type":"choice","options":["Planned start","Planned end","Actual start","Actual end"]},"offsetDays":{"label":"Offset in calendar days","type":"number"}}},"measurement":{"section":"collection","label":"Measurement plan","fields":{"outcomes":{"label":"Outcomes","type":"refs","targets":["outcome"]},"variables":{"label":"Variables","type":"refs","targets":["variable"]},"instruments":{"label":"Instruments","type":"refs","targets":["instrument"]},"occasions":{"label":"Assessment occasions","type":"refs","targets":["occasion"]},"units":{"label":"Research units","type":"refs","targets":["unit"]},"procedures":{"label":"Collection procedures","type":"text"},"designs":{"label":"Design components","type":"refs","targets":["design"]}}},"protection":{"section":"blinding","label":"Protection specification","fields":{"members":{"label":"Planned team members","type":"refs","targets":["member"]},"roles":{"label":"Research roles","type":"tags"},"information":{"label":"Information to conceal","type":"text"},"disclosure":{"label":"Disclosure conditions","type":"text"},"analysisLock":{"label":"Analysis lock required","type":"boolean"},"independentAuthorization":{"label":"Independent authorization","type":"boolean"}}},"analysis":{"section":"analysis","label":"Analysis specification","fields":{"questions":{"label":"Research questions","type":"refs","targets":["question"]},"hypotheses":{"label":"Hypotheses","type":"refs","targets":["hypothesis"]},"outcomes":{"label":"Outcomes","type":"refs","targets":["outcome"]},"variables":{"label":"Variables and covariates","type":"refs","targets":["variable"]},"populations":{"label":"Populations","type":"refs","targets":["population"]},"conditions":{"label":"Conditions","type":"refs","targets":["condition"]},"occasions":{"label":"Assessment occasions","type":"refs","targets":["occasion"]},"classification":{"label":"Classification","type":"tags"},"estimand":{"label":"Estimand or target quantity","type":"text"},"contrast":{"label":"Contrast","type":"text"},"method":{"label":"Analysis method","type":"tags"},"threshold":{"label":"Decision threshold","type":"text"},"model":{"label":"Model specification","type":"text"},"missing":{"label":"Missing data procedure","type":"text"},"sensitivity":{"label":"Sensitivity analyses","type":"text"},"designs":{"label":"Design components","type":"refs","targets":["design"]}}},"approval":{"section":"ethics","label":"Ethics or governance record","fields":{"organization":{"label":"Organization","type":"text"},"status":{"label":"Status","type":"tags"},"reference":{"label":"Reference","type":"text"},"date":{"label":"Date","type":"date"}}},"output":{"section":"reporting","label":"Planned output or registration","fields":{"classification":{"label":"Output type","type":"tags"},"audience":{"label":"Audience or destination","type":"text"},"reference":{"label":"Registration or reporting reference","type":"text"},"sharing":{"label":"Sharing intentions","type":"text"}}}}'::jsonb;
 used jsonb:='{}'::jsonb; section_key text; field_key text; sec jsonb; fields jsonb; e jsonb; eid text; kind text; value jsonb; f jsonb; spec jsonb; filled boolean; ref text; timing jsonb;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>262144 then raise invalid_parameter_value using message='Invalid protocol or total size exceeds 256 KiB.'; end if;
 if (select count(*) from jsonb_object_keys(d))<>11 then raise invalid_parameter_value using message='Invalid protocol sections.'; end if;
 for section_key in select jsonb_object_keys(sections) loop
  sec:=d->section_key; fields:=sec->'fields';
  if jsonb_typeof(sec) is distinct from 'object' or jsonb_typeof(fields) is distinct from 'object' or jsonb_typeof(sec->'notes') is distinct from 'string' or jsonb_typeof(sec->'records') is distinct from 'array' or jsonb_typeof(sec->'extras') is distinct from 'array' or coalesce(sec->>'status','') not in ('unspecified','specified','not_applicable') then raise invalid_parameter_value using message='Invalid structured section.'; end if;
  if (select count(*) from jsonb_object_keys(sec))<>5 or (select count(*) from jsonb_object_keys(fields))<>jsonb_array_length(sections->section_key) or char_length(sec->>'notes')>4000 or jsonb_array_length(sec->'records')>100 then raise invalid_parameter_value using message='Invalid section fields or limits.'; end if;
  filled:=sec->>'notes' ~ '[^[:space:]]' or jsonb_array_length(sec->'records')>0 or jsonb_array_length(sec->'extras')>0;
  for field_key in select jsonb_array_elements_text(sections->section_key) loop
   if jsonb_typeof(fields->field_key) is distinct from 'string' or char_length(fields->>field_key)>4000 then raise invalid_parameter_value using message='Invalid narrative field.'; end if;
   filled:=filled or fields->>field_key ~ '[^[:space:]]';
  end loop;
  if (sec->>'status'='specified') is distinct from filled then raise invalid_parameter_value using message='Section status does not match content.'; end if;
  used:=blindstats_protocol.validate_extras_v2(sec->'extras',used);
  for e in select x.value from jsonb_array_elements(sec->'records') x loop
   if jsonb_typeof(e) is distinct from 'object' then raise invalid_parameter_value using message='Invalid research entity.'; end if;
   if (select count(*) from jsonb_object_keys(e))<>6 or not (e ?& array['id','kind','name','notes','values','extras']) or jsonb_typeof(e->'id') is distinct from 'string' or jsonb_typeof(e->'kind') is distinct from 'string' or jsonb_typeof(e->'name') is distinct from 'string' or jsonb_typeof(e->'notes') is distinct from 'string' or jsonb_typeof(e->'values') is distinct from 'object' or jsonb_typeof(e->'extras') is distinct from 'array' then raise invalid_parameter_value using message='Invalid research entity.'; end if;
   eid:=e->>'id'; kind:=e->>'kind'; spec:=specs->kind;
   if eid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or used ? eid or spec->>'section' is distinct from section_key or char_length(e->>'name')>200 or char_length(e->>'notes')>4000 then raise invalid_parameter_value using message='Invalid or duplicate entity identifier or kind.'; end if;
   if e->>'name' !~ '[^[:space:]]' and e->>'notes' !~ '[^[:space:]]' and e->'values'='{}'::jsonb and e->'extras'='[]'::jsonb then raise invalid_parameter_value using message='Empty research entity.'; end if;
   used:=used||jsonb_build_object(eid,kind);
   used:=blindstats_protocol.validate_extras_v2(e->'extras',used);
   for field_key,value in select x.key,x.value from jsonb_each(e->'values') x loop
    f:=spec->'fields'->field_key;
    if f is null or not blindstats_protocol.valid_value_v2(value,f) then raise invalid_parameter_value using message='Invalid structured value.'; end if;
    if (kind='sample' and field_key='target') or (kind='stratum' and field_key='capacity') then
     if (value #>> '{}')::numeric<1 or trunc((value #>> '{}')::numeric)<>(value #>> '{}')::numeric then raise invalid_parameter_value using message='Sample sizes and capacities must be positive integers.'; end if;
    end if;
   end loop;
   if kind='occasion' and (e->'values') ?| array['assessmentAnchor','offsetDays'] then
    timing:=e->'values';
    if not (timing ?& array['assessmentAnchor','offsetDays','phases']) or jsonb_array_length(timing->'phases')<>1
       or abs((timing->>'offsetDays')::numeric)>36500 or trunc((timing->>'offsetDays')::numeric)<>(timing->>'offsetDays')::numeric then
      raise invalid_parameter_value using message='Link one phase and specify an anchor with a whole-day offset.';
    end if;
   end if;
   if kind='phase' then
    timing := (e->'values') - 'description';
    if timing <> '{}'::jsonb then
     -- The field loop above has already checked JSON types, choices and numeric limits.
     if not (timing ?& array['durationMode','durationUnit']) or not (
       case timing->>'durationMode'
        when 'Fixed' then timing ? 'duration' and not (timing ?| array['minimum','maximum','plannedDefault'])
        when 'Range' then timing ?& array['minimum','maximum'] and not (timing ? 'duration')
        when 'Minimum only' then timing ? 'minimum' and not (timing ?| array['maximum','duration'])
        when 'Maximum only' then timing ? 'maximum' and not (timing ?| array['minimum','duration'])
        else false end
     ) then raise invalid_parameter_value using message='Invalid phase duration fields.'; end if;
     if (timing->>'duration')::numeric <= 0 or (timing->>'minimum')::numeric <= 0
       or (timing->>'maximum')::numeric <= 0 or (timing->>'plannedDefault')::numeric <= 0
       or (timing->>'minimum')::numeric > (timing->>'maximum')::numeric
       or (timing->>'plannedDefault')::numeric < (timing->>'minimum')::numeric
       or (timing->>'plannedDefault')::numeric > (timing->>'maximum')::numeric
     then raise invalid_parameter_value using message='Invalid phase duration limits.'; end if;
    end if;
   end if;
  end loop;
 end loop;
 for sec in select x.value from jsonb_each(d) x loop
  for e in select x.value from jsonb_array_elements(sec->'records') x loop
   for field_key,value in select x.key,x.value from jsonb_each(e->'values') x loop
    f:=specs->(e->>'kind')->'fields'->field_key;
    if f->>'type'='refs' then
     for ref in select jsonb_array_elements_text(value) loop
      if ref=e->>'id' or not coalesce((f->'targets') ? (used->>ref),false) then raise invalid_parameter_value using message='Missing or incompatible protocol entity reference.'; end if;
     end loop;
    end if;
   end loop;
  end loop;
 end loop;
end; $$;

-- Collection remains the source of task identity and response evidence.
create table blindstats_collection.assessment_dates (
 study_id uuid not null, task_id uuid not null, revision integer not null check(revision>0),
 due date, basis jsonb, reason text, recorded_by uuid not null, recorded_at timestamptz not null default clock_timestamp(),
 primary key(study_id,task_id,revision),
 foreign key(study_id,task_id) references blindstats_collection.tasks(study_id,id),
 check(due is not null or basis is not null),
 check(reason is null or char_length(reason) between 1 and 500)
);
alter table blindstats_collection.assessment_dates enable row level security;
revoke all on blindstats_collection.assessment_dates from public,anon,authenticated,service_role;
create trigger immutable_assessment_date before update or delete on blindstats_collection.assessment_dates
 for each row execute function blindstats_collection.immutable();

-- Only the date projection. No free text, allocation, instrument questions or response values.
create function blindstats_collection.assessment_rules(s uuid)
returns table(rule jsonb) language sql stable set search_path='' as $$
 select jsonb_build_object('version',p.version,'id',e->>'id','name',btrim(e->>'name'),'phase',c.phase_id,
 'phaseName',c.name,'source','protocol','anchor',e#>>'{values,assessmentAnchor}','days',(e#>>'{values,offsetDays}')::numeric::integer)
 from blindstats_protocol.versions p
 cross join lateral jsonb_array_elements(p.content#>'{collection,records}') e
 join blindstats_collection.phase_choices(s,p.version) c on c.source='protocol' and c.phase_id::text=e#>>'{values,phases,0}'
 where p.study_id=s and p.version=(select max(v.version) from blindstats_protocol.versions v where v.study_id=s)
 and p.content#>>'{collection,status}'='specified' and e->>'name' !~ '[[:cntrl:]]'
 and e->>'kind'='occasion' and e->>'name' ~ '[^[:space:]]' and e#>>'{values,assessmentAnchor}' is not null
$$;

create function blindstats_collection.assessment_basis(s uuid,u uuid,rule jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare r blindstats_collection.phase_revisions%rowtype; anchor_date date; proposed date;
begin
 if rule is null then return null; end if;
 select * into r from blindstats_collection.phase_revisions
 where study_id=s and unit_id=u and source=rule->>'source' and phase_id=(rule->>'phase')::uuid
 order by revision desc limit 1;
 if found and not r.removed and r.source_version is not distinct from (rule->>'version')::integer then
  anchor_date:=case rule->>'anchor' when 'Planned start' then r.planned_start when 'Planned end' then r.planned_end
   when 'Actual start' then r.actual_start when 'Actual end' then r.actual_end end;
 end if;
 proposed:=anchor_date+(rule->>'days')::integer;
 if proposed<date '0001-01-01' or proposed>date '9999-12-31' then raise invalid_parameter_value; end if;
 return jsonb_build_object('rule',rule,'anchorDate',anchor_date,'phaseRevision',r.revision,'suggestion',proposed,
  'available',r.revision is not null and not r.removed and r.source_version is not distinct from (rule->>'version')::integer);
end; $$;

create function public.assessment_options_v1(p_study_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s uuid:=p_study_id;
begin
 if blindstats_collection.phase_access(s) is not true then raise insufficient_privilege; end if;
 return jsonb_build_object(
  'rules',coalesce((select jsonb_agg(rule order by rule->>'name',rule->>'id') from blindstats_collection.assessment_rules(s)),'[]'::jsonb),
  'occasions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label) order by label) from blindstats_collection.occasions where study_id=s),'[]'::jsonb),
  'instruments',coalesce((select jsonb_agg(jsonb_build_object('id',instrument_id,'title',definition->>'title','version',version)
    order by definition->>'title',instrument_id,version desc) from blindstats_collection.instrument_versions where study_id=s),'[]'::jsonb));
end; $$;

-- Preview and apply share the same decision. Recompute under the Study write lock.
create function public.assessment_preview_v1(p_study_id uuid,p_units uuid[],p_spec jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s uuid:=p_study_id; rule jsonb; fixed date; label_text text; title_text text; i uuid; o uuid; v integer; rows_out jsonb;
begin
 if blindstats_collection.phase_access(s) is not true then raise insufficient_privilege; end if;
 if p_units is null or array_ndims(p_units) is distinct from 1 or cardinality(p_units) not between 1 and 50
 or (select count(*) from blindstats_collection.units where study_id=s and id=any(p_units))<>cardinality(p_units)
 or jsonb_typeof(p_spec) is distinct from 'object' or octet_length(p_spec::text)>4096
 or not (p_spec ?& array['occasion','instrument','version','date','rule','protocol'])
 or p_spec-array['occasion','instrument','version','date','rule','protocol']<>'{}'::jsonb then raise invalid_parameter_value; end if;
 i:=(p_spec->>'instrument')::uuid; o:=(p_spec->>'occasion')::uuid; v:=(p_spec->>'version')::integer;
 select label into label_text from blindstats_collection.occasions where study_id=s and id=o;
 select definition->>'title' into title_text from blindstats_collection.instrument_versions where study_id=s and instrument_id=i and version=v;
 if label_text is null or title_text is null then raise invalid_parameter_value; end if;
 if p_spec->>'rule' is not null then
  select a.rule into rule from blindstats_collection.assessment_rules(s) a
   where a.rule->>'id'=p_spec->>'rule' and a.rule->>'version'=p_spec->>'protocol';
  if rule is null or p_spec->>'date' is not null then raise serialization_failure; end if;
 else
  fixed:=blindstats_collection.phase_date(p_spec->>'date');
  if fixed is null or p_spec->>'protocol' is not null then raise invalid_parameter_value; end if;
 end if;
 select jsonb_agg(jsonb_build_object('unit',u.id,'name',u.research_id,'task',t.id,'basis',b.val,
  'date',coalesce(fixed::text,b.val->>'suggestion'),'action',
  case when t.instrument_version<>v then 'Version conflict'
       when exists(select 1 from blindstats_collection.responses r where r.study_id=s and r.task_id=t.id) then 'Already recorded'
       when exists(select 1 from blindstats_collection.assessment_dates d where d.study_id=s and d.task_id=t.id) then 'Already planned'
       when b.val->>'available'='false' then 'No matching phase'
       when t.id is null then 'New task' else 'Use existing task' end) order by u.research_id,u.id)
 into rows_out from blindstats_collection.units u
 left join blindstats_collection.tasks t on t.study_id=u.study_id and t.unit_id=u.id and t.occasion_id=o and t.instrument_id=i
 cross join lateral (select blindstats_collection.assessment_basis(s,u.id,rule) as val) b
 where u.study_id=s and u.id=any(p_units);
 return jsonb_build_object('spec',p_spec,'occasion',label_text,'instrument',title_text,'rows',rows_out);
end; $$;

create function public.assessment_apply_v1(p_study_id uuid,p_units uuid[],p_review jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare s uuid:=p_study_id; spec jsonb:=p_review->'spec'; reviewed jsonb; item jsonb; task uuid; added integer:=0;
begin
 perform blindstats_collection.phase_write_access(s);
 reviewed:=public.assessment_preview_v1(s,p_units,spec);
 if p_review is distinct from reviewed then raise serialization_failure; end if;
 for item in select value from jsonb_array_elements(reviewed->'rows') loop
  if item->>'action' not in ('New task','Use existing task') then continue; end if;
  task:=public.collection_schedule_v1(s,(item->>'unit')::uuid,(spec->>'occasion')::uuid,(spec->>'instrument')::uuid,(spec->>'version')::integer);
  perform blindstats_collection.charge(s,item);
  insert into blindstats_collection.assessment_dates(study_id,task_id,revision,due,basis,recorded_by)
  values(s,task,1,(item->>'date')::date,nullif(item->'basis','null'::jsonb),auth.uid());
  added:=added+1;
 end loop;
 return added;
end; $$;

create function public.assessment_revise_v1(p_study_id uuid,p_task uuid,p_revision integer,p_date text,p_reason text,p_basis jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare s uuid:=p_study_id; d blindstats_collection.assessment_dates%rowtype; u uuid; new_date date; updated_basis jsonb;
begin
 perform blindstats_collection.phase_write_access(s);
 select unit_id into u from blindstats_collection.tasks where study_id=s and id=p_task;
 select * into d from blindstats_collection.assessment_dates where study_id=s and task_id=p_task order by revision desc limit 1;
 if u is null or coalesce(d.revision,0) is distinct from p_revision or exists(select 1 from blindstats_collection.responses where study_id=s and task_id=p_task)
 then raise serialization_failure; end if;
 new_date:=blindstats_collection.phase_date(p_date);
 if new_date is null or new_date is not distinct from d.due or coalesce(p_reason,'') !~ '[^[:space:]]' or char_length(p_reason)>500 then raise invalid_parameter_value; end if;
 updated_basis:=blindstats_collection.assessment_basis(s,u,d.basis->'rule');
 if updated_basis is distinct from p_basis then raise serialization_failure; end if;
 perform blindstats_collection.charge(s,jsonb_build_object('date',new_date,'basis',updated_basis,'reason',p_reason));
 insert into blindstats_collection.assessment_dates(study_id,task_id,revision,due,basis,recorded_by,reason)
 values(s,p_task,p_revision+1,new_date,updated_basis,auth.uid(),btrim(p_reason));
 return p_revision+1;
end; $$;

create function public.assessment_report_v1(p_study_id uuid,p_units uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare s uuid:=p_study_id; result jsonb;
begin
 if blindstats_collection.phase_access(s) is not true then raise insufficient_privilege; end if;
 if p_units is not null and (cardinality(p_units) not between 1 and 50 or
 (select count(*) from blindstats_collection.units where study_id=s and id=any(p_units))<>cardinality(p_units)) then raise invalid_parameter_value; end if;
 with tasks as (
  select t.id task,u.research_id name,o.label occasion,v.definition->>'title' instrument,t.instrument_version version,
   coalesce(d.revision,0) revision,d.due,first_date.due original,
   blindstats_collection.assessment_basis(s,u.id,d.basis->'rule') basis,
   exists(select 1 from blindstats_collection.responses r where r.study_id=s and r.task_id=t.id) recorded
  from blindstats_collection.tasks t
  join blindstats_collection.units u on u.id=t.unit_id and u.study_id=s
  join blindstats_collection.occasions o on o.id=t.occasion_id and o.study_id=s
  join blindstats_collection.instrument_versions v on v.instrument_id=t.instrument_id and v.study_id=s and v.version=t.instrument_version
  left join lateral (select * from blindstats_collection.assessment_dates where study_id=s and task_id=t.id order by revision desc limit 1) d on true
  left join blindstats_collection.assessment_dates first_date on first_date.study_id=s and first_date.task_id=t.id and first_date.revision=1
  where t.study_id=s and (p_units is null or t.unit_id=any(p_units)) limit 1001
 )
 select jsonb_build_object('today',current_date,'rows',coalesce(jsonb_agg(to_jsonb(tasks) order by due,name,occasion,task),'[]'::jsonb)) into result from tasks;
 if jsonb_array_length(result->'rows')>1000 then raise program_limit_exceeded; end if;
 return result;
end; $$;

create function public.assessment_history_v1(p_study_id uuid,p_task uuid,p_before integer default null)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
begin
 if blindstats_collection.phase_access(p_study_id) is not true then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(h) order by revision desc),'[]'::jsonb)
 from (select revision,due,reason,basis,recorded_at from blindstats_collection.assessment_dates
 where study_id=p_study_id and task_id=p_task and (p_before is null or revision<p_before) order by revision desc limit 25) h);
end; $$;
revoke all on function blindstats_collection.assessment_rules(uuid),blindstats_collection.assessment_basis(uuid,uuid,jsonb)
 from public,anon,authenticated,service_role;
revoke all on function public.assessment_options_v1(uuid),public.assessment_preview_v1(uuid,uuid[],jsonb),
 public.assessment_apply_v1(uuid,uuid[],jsonb),public.assessment_revise_v1(uuid,uuid,integer,text,text,jsonb),
 public.assessment_report_v1(uuid,uuid[]),public.assessment_history_v1(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.assessment_options_v1(uuid),public.assessment_preview_v1(uuid,uuid[],jsonb),
 public.assessment_apply_v1(uuid,uuid[],jsonb),public.assessment_revise_v1(uuid,uuid,integer,text,text,jsonb),
 public.assessment_report_v1(uuid,uuid[]),public.assessment_history_v1(uuid,uuid,integer) to authenticated;
commit;
