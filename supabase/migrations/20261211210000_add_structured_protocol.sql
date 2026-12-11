-- v53 Implementation 02: additive version-aware structured protocol. Historical snapshots unchanged.
begin;
alter table blindstats_protocol.versions drop constraint versions_schema_version_check;
alter table blindstats_protocol.versions add constraint versions_schema_version_check check(schema_version in (1,2));
-- The extra fields and entities are private, same authorization boundary as v1.
create function blindstats_protocol.content_schema(d jsonb) returns integer language sql immutable set search_path='' as $$
 select case when d->'background' ? 'records' then 2 else 1 end;
$$;
create function blindstats_protocol.valid_value_v2(v jsonb,f jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare typ text:=f->>'type'; item jsonb; str text; parsed date;
begin
 if typ in ('text','date','choice','account') then
  if jsonb_typeof(v) is distinct from 'string' then return false; end if;
  str:=v #>> '{}';
  if char_length(str)>4000 or str !~ '[^[:space:]]' then return false; end if;
  if typ='choice' then return coalesce((f->'options') ? str,false); end if;
  if typ='account' then return str ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'; end if;
  if typ='date' then
   if str !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or left(str,4)='0000' then return false; end if;
   begin parsed:=make_date(substring(str,1,4)::integer,substring(str,6,2)::integer,substring(str,9,2)::integer); exception when datetime_field_overflow then return false; end;
   return parsed is not null;
  end if;
  return true;
 elsif typ='number' then
  return case when jsonb_typeof(v)='number' then abs((v #>> '{}')::numeric)<=1000000000000 else false end;
 elsif typ='boolean' then return jsonb_typeof(v) is not distinct from 'boolean';
 elsif typ in ('refs','tags') then
  if jsonb_typeof(v) is distinct from 'array' then return false; end if;
  if jsonb_array_length(v) not between 1 and 50 or (select count(distinct x) from jsonb_array_elements(v) x)<>jsonb_array_length(v) then return false; end if;
  for item in select value from jsonb_array_elements(v) loop
   if jsonb_typeof(item) is distinct from 'string' then return false; end if;
   str:=item #>> '{}';
   if char_length(str)>200 or str !~ '[^[:space:]]' or (typ='refs' and str !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then return false; end if;
  end loop;
  return true;
 end if;
 return false;
end; $$;
create function blindstats_protocol.validate_extras_v2(items jsonb, used jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare e jsonb; eid text;
begin
 if jsonb_typeof(items) is distinct from 'array' then raise invalid_parameter_value using message='Invalid additional fields.'; end if;
 if jsonb_array_length(items)>30 then raise invalid_parameter_value using message='Too many additional fields.'; end if;
 for e in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(e) is distinct from 'object' then raise invalid_parameter_value using message='Invalid additional field.'; end if;
  if (select count(*) from jsonb_object_keys(e))<>4 or not (e ?& array['id','label','type','value']) or jsonb_typeof(e->'id') is distinct from 'string' or jsonb_typeof(e->'label') is distinct from 'string' or jsonb_typeof(e->'type') is distinct from 'string' then raise invalid_parameter_value using message='Invalid additional field.'; end if;
  eid:=e->>'id';
  if eid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or used ? eid or char_length(e->>'label')>200 or e->>'label' !~ '[^[:space:]]' or e->>'type' not in ('text','number','boolean','date') or not blindstats_protocol.valid_value_v2(e->'value',e) then raise invalid_parameter_value using message='Invalid additional field value or identifier.'; end if;
  used:=used||jsonb_build_object(eid,'extra');
 end loop;
 return used;
end; $$;
create function blindstats_protocol.validate_content_v2(d jsonb) returns void language plpgsql immutable set search_path='' as $$
declare sections constant jsonb := '{"background":["rationale"],"questions":["questions","hypotheses"],"design":["design"],"population":["population","recruitment","sample"],"team":["roles"],"assignment":["plan"],"collection":["outcomes","instruments","occasions"],"blinding":["strategy"],"analysis":["approach","decisions"],"ethics":["governance"],"reporting":["reporting"]}'::jsonb;
 specs constant jsonb := '{"reference":{"section":"background","label":"Literature reference","fields":{"citation":{"label":"Citation","type":"text"},"url":{"label":"DOI or URL","type":"text"}}},"question":{"section":"questions","label":"Research question","fields":{"classification":{"label":"Classification","type":"tags"},"question":{"label":"Question","type":"text"}}},"hypothesis":{"section":"questions","label":"Hypothesis","fields":{"questions":{"label":"Research questions","type":"refs","targets":["question"]},"hypothesis":{"label":"Hypothesis","type":"text"},"classification":{"label":"Classification","type":"tags"}}},"design":{"section":"design","label":"Design classification","fields":{"classification":{"label":"Design tags","type":"tags"},"setting":{"label":"Setting","type":"text"}}},"unit":{"section":"design","label":"Research unit","fields":{"parent":{"label":"Higher-level units","type":"refs","targets":["unit"]},"description":{"label":"Description","type":"text"}}},"condition":{"section":"design","label":"Condition or group","fields":{"description":{"label":"Description","type":"text"},"exposures":{"label":"Interventions or exposures","type":"refs","targets":["exposure"]}}},"exposure":{"section":"design","label":"Intervention or exposure","fields":{"description":{"label":"Description","type":"text"}}},"phase":{"section":"design","label":"Study phase","fields":{"description":{"label":"Timing or description","type":"text"}}},"population":{"section":"population","label":"Population or cohort","fields":{"units":{"label":"Research units","type":"refs","targets":["unit"]},"description":{"label":"Population description","type":"text"},"inclusion":{"label":"Inclusion criteria","type":"text"},"exclusion":{"label":"Exclusion criteria","type":"text"},"start":{"label":"Recruitment start","type":"date"},"end":{"label":"Recruitment end","type":"date"}}},"sample":{"section":"population","label":"Sample size target","fields":{"population":{"label":"Population","type":"refs","targets":["population"]},"unit":{"label":"Unit type","type":"refs","targets":["unit"]},"target":{"label":"Target sample size","type":"number"},"rationale":{"label":"Sample size rationale","type":"text"}}},"member":{"section":"team","label":"Planned team member","fields":{"roles":{"label":"Research roles","type":"tags"},"responsibilities":{"label":"Responsibilities","type":"text"},"contact":{"label":"Contact or username","type":"text"},"account":{"label":"Linked Study member","type":"account"}}},"assignment":{"section":"assignment","label":"Assignment plan","fields":{"purpose":{"label":"Purpose","type":"text"},"units":{"label":"Assignment units","type":"refs","targets":["unit"]},"destinations":{"label":"Destinations","type":"refs","targets":["condition","member"]},"otherDestinations":{"label":"Other destinations","type":"text"},"method":{"label":"Assignment method","type":"tags"},"ratio":{"label":"Allocation ratio","type":"text"},"strata":{"label":"Stratification variables and rules","type":"text"}}},"stratum":{"section":"assignment","label":"Assignment stratum","fields":{"plans":{"label":"Assignment plans","type":"refs","targets":["assignment"]},"capacity":{"label":"Capacity","type":"number"},"criteria":{"label":"Stratum definition","type":"text"},"allocation":{"label":"Allocation targets","type":"text"}}},"variable":{"section":"collection","label":"Research variable","fields":{"classification":{"label":"Classification","type":"tags"},"units":{"label":"Research units","type":"refs","targets":["unit"]},"definition":{"label":"Definition","type":"text"},"scale":{"label":"Scale or coding","type":"text"}}},"outcome":{"section":"collection","label":"Outcome","fields":{"priority":{"label":"Outcome priority","type":"choice","options":["Primary","Secondary","Other"]},"variables":{"label":"Variables","type":"refs","targets":["variable"]},"units":{"label":"Research units","type":"refs","targets":["unit"]},"definition":{"label":"Outcome definition","type":"text"}}},"instrument":{"section":"collection","label":"Instrument","fields":{"description":{"label":"Description","type":"text"},"version":{"label":"Instrument version or external reference","type":"text"},"scoring":{"label":"Scoring procedure","type":"text"}}},"occasion":{"section":"collection","label":"Assessment occasion","fields":{"phases":{"label":"Study phases","type":"refs","targets":["phase"]},"timing":{"label":"Timing","type":"text"}}},"measurement":{"section":"collection","label":"Measurement plan","fields":{"outcomes":{"label":"Outcomes","type":"refs","targets":["outcome"]},"variables":{"label":"Variables","type":"refs","targets":["variable"]},"instruments":{"label":"Instruments","type":"refs","targets":["instrument"]},"occasions":{"label":"Assessment occasions","type":"refs","targets":["occasion"]},"units":{"label":"Research units","type":"refs","targets":["unit"]},"procedures":{"label":"Collection procedures","type":"text"}}},"protection":{"section":"blinding","label":"Protection specification","fields":{"members":{"label":"Planned team members","type":"refs","targets":["member"]},"roles":{"label":"Research roles","type":"tags"},"information":{"label":"Information to conceal","type":"text"},"disclosure":{"label":"Disclosure conditions","type":"text"},"analysisLock":{"label":"Analysis lock required","type":"boolean"},"independentAuthorization":{"label":"Independent authorization","type":"boolean"}}},"analysis":{"section":"analysis","label":"Analysis specification","fields":{"questions":{"label":"Research questions","type":"refs","targets":["question"]},"hypotheses":{"label":"Hypotheses","type":"refs","targets":["hypothesis"]},"outcomes":{"label":"Outcomes","type":"refs","targets":["outcome"]},"variables":{"label":"Variables and covariates","type":"refs","targets":["variable"]},"populations":{"label":"Populations","type":"refs","targets":["population"]},"conditions":{"label":"Conditions","type":"refs","targets":["condition"]},"occasions":{"label":"Assessment occasions","type":"refs","targets":["occasion"]},"classification":{"label":"Classification","type":"tags"},"estimand":{"label":"Estimand or target quantity","type":"text"},"contrast":{"label":"Contrast","type":"text"},"method":{"label":"Analysis method","type":"tags"},"threshold":{"label":"Decision threshold","type":"text"},"model":{"label":"Model specification","type":"text"},"missing":{"label":"Missing data procedure","type":"text"},"sensitivity":{"label":"Sensitivity analyses","type":"text"}}},"approval":{"section":"ethics","label":"Ethics or governance record","fields":{"organization":{"label":"Organization","type":"text"},"status":{"label":"Status","type":"tags"},"reference":{"label":"Reference","type":"text"},"date":{"label":"Date","type":"date"}}},"output":{"section":"reporting","label":"Planned output or registration","fields":{"classification":{"label":"Output type","type":"tags"},"audience":{"label":"Audience or destination","type":"text"},"reference":{"label":"Registration or reporting reference","type":"text"},"sharing":{"label":"Sharing intentions","type":"text"}}}}'::jsonb;
 used jsonb:='{}'::jsonb; section_key text; field_key text; sec jsonb; fields jsonb; e jsonb; eid text; kind text; value jsonb; f jsonb; spec jsonb; filled boolean; ref text;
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
create or replace function public.protocol_save_v1(p_study_id uuid,p_revision integer,p_content jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_d blindstats_protocol.drafts%rowtype; next_revision integer;
begin
 perform blindstats_protocol.require_access(p_study_id,'editor',true);
 perform blindstats_protocol.validate_content(p_content);
 select * into current_d from blindstats_protocol.drafts where study_id=p_study_id;
 if p_revision is distinct from coalesce(current_d.revision,0) then raise serialization_failure using message='Protocol draft changed. Reload before saving.'; end if;
 if blindstats_protocol.content_schema(current_d.content)=2 then raise invalid_parameter_value using message='Use the structured protocol editor; downgrade is not supported.'; end if;
 if current_d.content=p_content then return current_d.revision; end if;
 next_revision:=coalesce(current_d.revision,0)+1;
 insert into blindstats_protocol.drafts(study_id,revision,base_version,content,updated_by) values(p_study_id,next_revision,coalesce(current_d.base_version,0),p_content,auth.uid())
 on conflict(study_id) do update set revision=excluded.revision,content=excluded.content,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 return next_revision;
end; $$;
create function public.protocol_save_v2(p_study_id uuid,p_revision integer,p_content jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_d blindstats_protocol.drafts%rowtype; next_revision integer; member jsonb;
begin
 perform blindstats_protocol.require_access(p_study_id,'editor',true);
 perform blindstats_protocol.validate_content_v2(p_content);
 select * into current_d from blindstats_protocol.drafts where study_id=p_study_id;
 if p_revision is distinct from coalesce(current_d.revision,0) then raise serialization_failure using message='Protocol draft changed. Reload before saving.'; end if;
 -- Account links must refer to this Study's current roster, or be preserved unchanged from the prior draft.
 for member in select x.value from jsonb_array_elements(p_content->'team'->'records') x where x.value->'values' ? 'account' loop
  if not exists(select 1 from public.study_memberships where study_id=p_study_id and user_id=(member->'values'->>'account')::uuid) and not exists(select 1 from jsonb_array_elements(coalesce(current_d.content->'team'->'records','[]'::jsonb)) x where x.value->>'id'=member->>'id' and x.value->'values'->>'account'=member->'values'->>'account') then raise invalid_parameter_value using message='Select a member of this Study.'; end if;
 end loop;
 if current_d.content=p_content then return current_d.revision; end if;
 next_revision:=coalesce(current_d.revision,0)+1;
 insert into blindstats_protocol.drafts(study_id,revision,base_version,content,updated_by) values(p_study_id,next_revision,coalesce(current_d.base_version,0),p_content,auth.uid())
 on conflict(study_id) do update set revision=excluded.revision,content=excluded.content,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 return next_revision;
end; $$;
create or replace function public.protocol_commit_v1(p_study_id uuid,p_revision integer,p_reason text) returns integer
language plpgsql security definer set search_path='' as $$
declare d blindstats_protocol.drafts%rowtype; v integer; r text:=btrim(coalesce(p_reason,''));
begin
 perform blindstats_protocol.require_access(p_study_id,'administrator',true);
 select * into d from blindstats_protocol.drafts where study_id=p_study_id;
 if not found or p_revision is distinct from d.revision then raise serialization_failure using message='Save or reload the current draft before committing.'; end if;
 v:=d.base_version+1;
 if v>100 then raise invalid_parameter_value using message='Protocol version limit reached (100).'; end if;
 if char_length(r)>1000 or (v>1 and r !~ '[^[:space:]]') then raise invalid_parameter_value using message='An amendment reason is required (maximum 1000 characters).'; end if;
 if not exists(select 1 from jsonb_each(d.content) x where x.value->>'status'<>'unspecified') then raise invalid_parameter_value using message='Address at least one section before committing.'; end if;
 if exists(select 1 from blindstats_protocol.versions where study_id=p_study_id and version=d.base_version and content=d.content) then raise invalid_parameter_value using message='No changes to commit.'; end if;
 if blindstats_protocol.content_schema(d.content)=2 then perform blindstats_protocol.validate_content_v2(d.content); else perform blindstats_protocol.validate_content(d.content); end if;
 insert into blindstats_protocol.versions(study_id,version,base_version,schema_version,content,committed_by,reason) values(p_study_id,v,d.base_version,blindstats_protocol.content_schema(d.content),d.content,auth.uid(),r);
 update blindstats_protocol.drafts set base_version=v,revision=revision+1,updated_at=clock_timestamp(),updated_by=auth.uid() where study_id=p_study_id;
 return v;
end; $$;
revoke all on function blindstats_protocol.content_schema(jsonb),blindstats_protocol.valid_value_v2(jsonb,jsonb),blindstats_protocol.validate_extras_v2(jsonb,jsonb),blindstats_protocol.validate_content_v2(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.protocol_save_v2(uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.protocol_save_v2(uuid,integer,jsonb) to authenticated;
commit;
