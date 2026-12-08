-- v50 initial standalone collection slice. No existing scientific workflows changed.
begin;
create schema blindstats_collection;
revoke all on schema blindstats_collection from public, anon, authenticated, service_role;

create table blindstats_collection.units (
 study_id uuid not null references public.studies(id) on delete restrict,
 id uuid not null default gen_random_uuid(),
 research_id text not null check (research_id ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$'),
 unit_type text not null check (char_length(btrim(unit_type)) between 1 and 80),
 parent_id uuid,
 created_by uuid not null, created_at timestamptz not null default clock_timestamp(),
 primary key(study_id,id), unique(study_id,research_id),
 foreign key(study_id,parent_id) references blindstats_collection.units(study_id,id),
 check(parent_id is null or parent_id<>id)
);
create table blindstats_collection.instrument_versions (
 study_id uuid not null references public.studies(id) on delete restrict,
 instrument_id uuid not null,
 version integer not null check(version>0),
 definition jsonb not null,
 published_by uuid not null, published_at timestamptz not null default clock_timestamp(),
 primary key(study_id,instrument_id,version)
);
create table blindstats_collection.occasions (
 study_id uuid not null references public.studies(id) on delete restrict,
 id uuid not null default gen_random_uuid(), label text not null check(char_length(btrim(label)) between 1 and 120),
 created_by uuid not null, created_at timestamptz not null default clock_timestamp(),
 primary key(study_id,id), unique(study_id,label)
);
-- Scheduling is independent of any response, so not yet recorded is observable.
create table blindstats_collection.tasks (
 study_id uuid not null references public.studies(id) on delete restrict,
 id uuid not null default gen_random_uuid(), unit_id uuid not null, occasion_id uuid not null,
 instrument_id uuid not null, instrument_version integer not null,
 created_by uuid not null, created_at timestamptz not null default clock_timestamp(),
 primary key(study_id,id), unique(study_id,unit_id,occasion_id,instrument_id),
 foreign key(study_id,unit_id) references blindstats_collection.units(study_id,id),
 foreign key(study_id,occasion_id) references blindstats_collection.occasions(study_id,id),
 foreign key(study_id,instrument_id,instrument_version) references blindstats_collection.instrument_versions(study_id,instrument_id,version)
);
create table blindstats_collection.responses (
 study_id uuid not null, task_id uuid not null, revision integer not null check(revision>0),
 answers jsonb not null, reason text,
 -- Entry actor and observation unit are intentionally different identities.
 entry_actor_id uuid not null, entry_mode text not null check(entry_mode='study_personnel'),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(study_id,task_id,revision),
 foreign key(study_id,task_id) references blindstats_collection.tasks(study_id,id),
 check((revision=1 and reason is null) or (revision>1 and reason is not null and char_length(btrim(reason)) between 1 and 500))
);
create table blindstats_collection.usage (
 study_id uuid primary key references public.studies(id) on delete restrict,
 charged_bytes bigint not null check(charged_bytes>=0)
);
create table blindstats_collection.limits (
 plan_code text primary key references blindstats_membership.plans(code),
 byte_limit bigint not null check(byte_limit>=0)
);
-- Provisional logical-byte ceilings, distinct from managed research-file quota.
insert into blindstats_collection.limits values ('free',26214400),('pro',262144000);

create function blindstats_collection.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Collection records are immutable.'; end; $$;
do $$ declare t text; begin
 foreach t in array array['units','instrument_versions','occasions','tasks','responses','usage','limits'] loop
  execute format('alter table blindstats_collection.%I enable row level security',t);
  if t not in ('usage','limits') then
   execute format('create trigger immutable_record before update or delete on blindstats_collection.%I for each row execute function blindstats_collection.immutable()',t);
  end if;
 end loop;
end; $$;

-- Initial standalone slice is restricted to Study administrators, not all members.
-- Dedicated, occasion/instrument-scoped collection grants precede integration.
-- No access to allocation, file contents or blinding schemas from these RPCs.
create function blindstats_collection.assert_access(p_study uuid,p_write boolean) returns void
language plpgsql volatile set search_path='' as $$
declare s public.studies%rowtype; locked_count integer;
begin
 if auth.uid() is null or not public.has_study_capability(p_study,'study.manage')
 or not public.has_study_capability(p_study,'membership.manage')
 or not public.has_study_capability(p_study,'capability.manage') then
  raise exception using errcode='42501',message='Collection access denied.';
 end if;
 if p_write then
  select * into s from public.studies where id=p_study for update;
 else
  select * into s from public.studies where id=p_study;
 end if;
 if not found or s.file_protection is distinct from 'managed_at_rest_v1' then
  raise exception using errcode='42501',message='Hosted collection requires a managed-storage Study.';
 end if;
 if p_write then
  if s.lifecycle<>'active' then raise exception 'Study is archived.'; end if;
  -- Hold the current grants until commit; a concurrent revocation cannot
  -- pass between the authoritative permission check and the write.
  perform 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=auth.uid()
   and c.capability in ('study.manage','membership.manage','capability.manage') order by c.capability for share;
  get diagnostics locked_count=row_count;
  if locked_count<>3 then raise exception using errcode='42501',message='Collection access denied.'; end if;
 end if;
end; $$;

-- Sponsor-wide serialization; archived Studies and all historical revisions count.
-- Fixed overhead per record prevents tiny-row abuse. This is not physical disk usage.
create function blindstats_collection.charge(p_study uuid,p_payload jsonb) returns void
language plpgsql volatile set search_path='' as $$
declare sponsor uuid; cap bigint; used bigint; charge_bytes bigint;
begin
 select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=p_study;
 perform blindstats_membership.lock_account(sponsor);
 select l.byte_limit into cap from blindstats_collection.limits l
 where l.plan_code=(blindstats_membership.effective_plan(sponsor)).code;
 select coalesce(sum(u.charged_bytes),0) into used from blindstats_membership.study_sponsorships sp
 join blindstats_collection.usage u on u.study_id=sp.study_id where sp.sponsor_id=sponsor;
 charge_bytes:=1024+octet_length(p_payload::text);
 if cap is null or used+charge_bytes>cap then
  raise exception using errcode='BS001',message='The Study sponsor has insufficient hosted collection allowance. Existing records remain readable.';
 end if;
 insert into blindstats_collection.usage(study_id,charged_bytes) values(p_study,charge_bytes)
 on conflict(study_id) do update set charged_bytes=blindstats_collection.usage.charged_bytes+excluded.charged_bytes;
end; $$;

-- Validate exactly one portable instrument format. No executable content.
create function blindstats_collection.validate_definition(d jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare item jsonb; opt jsonb; ids text[]:='{}'; oids text[]; codes integer[]; k text; oid text; c integer;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>131072
 or d-array['schemaVersion','title','items']<>'{}'::jsonb
 or d->'schemaVersion' is distinct from '1'::jsonb
 or jsonb_typeof(d->'title') is distinct from 'string' or char_length(btrim(d->>'title')) not between 1 and 200
 or jsonb_typeof(d->'items') is distinct from 'array' then raise exception 'Invalid instrument definition.'; end if;
 if jsonb_array_length(d->'items') not between 1 and 100 then raise exception 'Use 1 to 100 items.'; end if;
 for item in select value from jsonb_array_elements(d->'items') loop
  if jsonb_typeof(item) is distinct from 'object' or item-array['id','label','type','options']<>'{}'::jsonb
  or jsonb_typeof(item->'id') is distinct from 'string' or (item->>'id') !~ '^[A-Za-z][A-Za-z0-9_]{0,63}$'
  or jsonb_typeof(item->'label') is distinct from 'string' or char_length(btrim(item->>'label')) not between 1 and 1000
  or jsonb_typeof(item->'type') is distinct from 'string' or item->>'type' not in ('text','integer','decimal','date','single_choice','multiple_choice') then
   raise exception 'Invalid instrument item.';
  end if;
  k:=item->>'id'; if k=any(ids) then raise exception 'Duplicate variable identifier.'; end if; ids:=array_append(ids,k);
  if item->>'type' in ('single_choice','multiple_choice') then
   if jsonb_typeof(item->'options') is distinct from 'array' then raise exception 'Choice item needs options.'; end if;
   if jsonb_array_length(item->'options') not between 2 and 50 then raise exception 'Use 2 to 50 options.'; end if;
   oids:='{}'; codes:='{}';
   for opt in select value from jsonb_array_elements(item->'options') loop
    if jsonb_typeof(opt) is distinct from 'object' or opt-array['id','label','code']<>'{}'::jsonb
    or jsonb_typeof(opt->'id') is distinct from 'string' or (opt->>'id') !~ '^[A-Za-z][A-Za-z0-9_]{0,63}$'
    or jsonb_typeof(opt->'label') is distinct from 'string' or char_length(btrim(opt->>'label')) not between 1 and 300
    or jsonb_typeof(opt->'code') is distinct from 'number' or (opt->>'code') !~ '^-?[0-9]{1,6}$' then raise exception 'Invalid choice option.'; end if;
    oid:=opt->>'id'; c:=(opt->>'code')::integer;
    if oid=any(oids) or c=any(codes) then raise exception 'Duplicate option identifier or code.'; end if;
    oids:=array_append(oids,oid); codes:=array_append(codes,c);
   end loop;
  elsif item ? 'options' then raise exception 'Options are only valid for choice items.';
  end if;
 end loop;
end; $$;

create function blindstats_collection.validate_answers(d jsonb,a jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare item jsonb; answer jsonb; v jsonb; k text; typ text; chosen text; seen text[]; dt date;
begin
 if jsonb_typeof(a) is distinct from 'object' or octet_length(a::text)>131072 then raise exception 'Invalid response.'; end if;
 if (select count(*) from jsonb_object_keys(a))<>jsonb_array_length(d->'items') then raise exception 'Every item requires an observed value or explicit missing reason.'; end if;
 for item in select value from jsonb_array_elements(d->'items') loop
  k:=item->>'id'; typ:=item->>'type'; answer:=a->k;
  if jsonb_typeof(answer) is distinct from 'object' then raise exception 'Missing item response.'; end if;
  if answer->>'state'='missing' then
   if answer-array['state','reason']<>'{}'::jsonb or jsonb_typeof(answer->'reason') is distinct from 'string'
   or answer->>'reason' not in ('not_collected','declined','not_applicable') then raise exception 'Invalid missing reason.'; end if;
   continue;
  end if;
  if answer->>'state' is distinct from 'observed' or answer-array['state','value']<>'{}'::jsonb then raise exception 'Invalid response state.'; end if;
  v:=answer->'value';
  if typ='text' then
   if jsonb_typeof(v) is distinct from 'string' or char_length(btrim(v#>>'{}')) not between 1 and 4000 then raise exception 'Invalid text response.'; end if;
  elsif typ in ('integer','decimal') then
   if jsonb_typeof(v) is distinct from 'number' then raise exception 'Invalid numeric response.'; end if;
   if abs((v#>>'{}')::numeric)>1000000000000 or (typ='integer' and trunc((v#>>'{}')::numeric)<>(v#>>'{}')::numeric) then raise exception 'Numeric response outside supported range or type.'; end if;
  elsif typ='date' then
   if jsonb_typeof(v) is distinct from 'string' or (v#>>'{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid date response.'; end if;
   dt:=(v#>>'{}')::date;
   if to_char(dt,'YYYY-MM-DD') is distinct from v#>>'{}' then raise exception 'Invalid date response.'; end if;
  elsif typ='single_choice' then
   if jsonb_typeof(v) is distinct from 'string' or not exists(select 1 from jsonb_array_elements(item->'options') o where o->>'id'=v#>>'{}') then raise exception 'Unknown choice.'; end if;
  elsif typ='multiple_choice' then
   if jsonb_typeof(v) is distinct from 'array' then raise exception 'Invalid multiple choice.'; end if;
   if jsonb_array_length(v) not between 1 and 50 then raise exception 'Choose at least one option or mark missing.'; end if;
   seen:='{}';
   for chosen in select value#>>'{}' from jsonb_array_elements(v) where jsonb_typeof(value)='string' loop
    if chosen=any(seen) or not exists(select 1 from jsonb_array_elements(item->'options') o where o->>'id'=chosen) then raise exception 'Unknown or duplicate choice.'; end if;
    seen:=array_append(seen,chosen);
   end loop;
   if cardinality(seen)<>jsonb_array_length(v) then raise exception 'Invalid multiple choice value.'; end if;
  end if;
 end loop;
end; $$;

-- All writes are versioned RPCs. IDs generated server-side, immutable natural
-- keys and expected versions reject stale/double submissions. No direct DML.
create function public.collection_register_unit_v1(p_study_id uuid,p_research_id text,p_unit_type text,p_parent_id uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; existing blindstats_collection.units%rowtype;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if p_research_id is null or p_research_id !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$' or p_unit_type is null or char_length(btrim(p_unit_type)) not between 1 and 80 then raise exception 'Invalid pseudonymous identifier or unit type.'; end if;
 select * into existing from blindstats_collection.units where study_id=p_study_id and research_id=p_research_id;
 if found then
  if existing.unit_type=btrim(p_unit_type) and existing.parent_id is not distinct from p_parent_id then return existing.id; end if;
  raise exception 'Research identifier already registered with different attributes.';
 end if;
 if p_parent_id is not null and not exists(select 1 from blindstats_collection.units where study_id=p_study_id and id=p_parent_id) then raise exception 'Parent unit not found.'; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_research_id,p_unit_type,p_parent_id));
 insert into blindstats_collection.units(study_id,research_id,unit_type,parent_id,created_by) values(p_study_id,p_research_id,btrim(p_unit_type),p_parent_id,auth.uid()) returning id into result;
 return result;
end; $$;

create function public.collection_publish_v1(p_study_id uuid,p_instrument_id uuid,p_expected_version integer,p_definition jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare latest integer; old_item jsonb; new_item jsonb; old_option jsonb; new_option jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if p_instrument_id is null or p_expected_version is null or p_expected_version<0 then raise exception 'Invalid instrument identity/version.'; end if;
 perform blindstats_collection.validate_definition(p_definition);
 select coalesce(max(version),0) into latest from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id;
 if latest<>p_expected_version then
  if latest=p_expected_version+1 and exists(select 1 from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=latest and definition=p_definition and published_by=auth.uid()) then return latest; end if;
  raise exception 'Instrument version changed; reload before publishing.';
 end if;
 -- Across all prior versions, a retained identifier cannot change type or
 -- associate an existing option ID/code with a different code/ID.
 for old_item,new_item in
  select o.value,n.value from blindstats_collection.instrument_versions v
  cross join lateral jsonb_array_elements(v.definition->'items') o
  join lateral jsonb_array_elements(p_definition->'items') n on n.value->>'id'=o.value->>'id'
  where v.study_id=p_study_id and v.instrument_id=p_instrument_id
 loop
  if old_item->>'type'<>new_item->>'type' then raise exception 'Use a new variable identifier for a changed item type.'; end if;
  for old_option,new_option in select o.value,n.value from jsonb_array_elements(coalesce(old_item->'options','[]'::jsonb)) o join jsonb_array_elements(coalesce(new_item->'options','[]'::jsonb)) n on o.value->>'id'=n.value->>'id' or o.value->'code'=n.value->'code' loop
   if old_option->>'id'<>new_option->>'id' or old_option->'code'<>new_option->'code' then raise exception 'Option identifiers and codes must retain their mapping.'; end if;
  end loop;
 end loop;
 perform blindstats_collection.charge(p_study_id,p_definition);
 insert into blindstats_collection.instrument_versions(study_id,instrument_id,version,definition,published_by) values(p_study_id,p_instrument_id,latest+1,p_definition,auth.uid());
 return latest+1;
end; $$;

create function public.collection_create_occasion_v1(p_study_id uuid,p_label text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if p_label is null or char_length(btrim(p_label)) not between 1 and 120 then raise exception 'Invalid occasion label.'; end if;
 select id into result from blindstats_collection.occasions where study_id=p_study_id and label=btrim(p_label);
 if found then return result; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_label));
 insert into blindstats_collection.occasions(study_id,label,created_by) values(p_study_id,btrim(p_label),auth.uid()) returning id into result;
 return result;
end; $$;

create function public.collection_schedule_v1(p_study_id uuid,p_unit_id uuid,p_occasion_id uuid,p_instrument_id uuid,p_version integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare t blindstats_collection.tasks%rowtype; result uuid;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 select * into t from blindstats_collection.tasks where study_id=p_study_id and unit_id=p_unit_id and occasion_id=p_occasion_id and instrument_id=p_instrument_id;
 if found then
  if t.instrument_version=p_version then return t.id; end if;
  raise exception 'A collection task already pins a different instrument version.';
 end if;
 if not exists(select 1 from blindstats_collection.units where study_id=p_study_id and id=p_unit_id)
 or not exists(select 1 from blindstats_collection.occasions where study_id=p_study_id and id=p_occasion_id)
 or not exists(select 1 from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=p_version) then raise exception 'Unknown collection unit, occasion or published version.'; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_unit_id,p_occasion_id,p_instrument_id,p_version));
 insert into blindstats_collection.tasks(study_id,unit_id,occasion_id,instrument_id,instrument_version,created_by) values(p_study_id,p_unit_id,p_occasion_id,p_instrument_id,p_version,auth.uid()) returning id into result;
 return result;
end; $$;

create function public.collection_record_v1(p_study_id uuid,p_task_id uuid,p_expected_revision integer,p_answers jsonb,p_reason text default null) returns integer
language plpgsql security definer set search_path='' as $$
declare d jsonb; latest integer;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if p_expected_revision is null or p_expected_revision<0 then raise exception 'Invalid response revision.'; end if;
 select v.definition into d from blindstats_collection.tasks t join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version) where t.study_id=p_study_id and t.id=p_task_id;
 if not found then raise exception 'Collection task not found.'; end if;
 perform blindstats_collection.validate_answers(d,p_answers);
 if (p_expected_revision=0 and p_reason is not null) or (p_expected_revision>0 and (p_reason is null or char_length(btrim(p_reason)) not between 1 and 500)) then raise exception 'Corrections require a reason; initial entries must not include one.'; end if;
 select coalesce(max(revision),0) into latest from blindstats_collection.responses where study_id=p_study_id and task_id=p_task_id;
 if latest<>p_expected_revision then
  if latest=p_expected_revision+1 and exists(select 1 from blindstats_collection.responses where study_id=p_study_id and task_id=p_task_id and revision=latest and answers=p_answers and reason is not distinct from p_reason and entry_actor_id=auth.uid()) then return latest; end if;
  raise exception 'Response changed; reload before recording.';
 end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_answers,p_reason));
 insert into blindstats_collection.responses(study_id,task_id,revision,answers,reason,entry_actor_id,entry_mode) values(p_study_id,p_task_id,latest+1,p_answers,p_reason,auth.uid(),'study_personnel');
 return latest+1;
end; $$;

-- Bounded reads. Page size fixed; lists include no allocation information.
-- Read individual instrument/task details to avoid returning many large JSON blobs.
create function public.collection_list_v1(p_study_id uuid,p_kind text,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 if p_offset is null or p_offset<0 then raise exception 'Invalid offset.'; end if;
 case p_kind
 when 'units' then select jsonb_agg(to_jsonb(q)) into result from (select id,research_id,unit_type,parent_id from blindstats_collection.units where study_id=p_study_id order by research_id,id limit 51 offset p_offset) q;
 when 'instruments' then select jsonb_agg(to_jsonb(q)) into result from (select instrument_id,version,definition->>'title' as title from blindstats_collection.instrument_versions where study_id=p_study_id order by instrument_id,version desc limit 51 offset p_offset) q;
 when 'occasions' then select jsonb_agg(to_jsonb(q)) into result from (select id,label from blindstats_collection.occasions where study_id=p_study_id order by label,id limit 51 offset p_offset) q;
 when 'tasks' then select jsonb_agg(to_jsonb(q)) into result from (select t.id,u.research_id,o.label as occasion,v.definition->>'title' as title,t.instrument_version,coalesce((select max(r.revision) from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id),0) as revision from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id) join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id) join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version) where t.study_id=p_study_id order by t.created_at,t.id limit 51 offset p_offset) q;
 else raise exception 'Unknown collection list.';
 end case;
 return coalesce(result,'[]'::jsonb);
end; $$;
create function public.collection_get_instrument_v1(p_study_id uuid,p_instrument_id uuid,p_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select to_jsonb(v) into result from blindstats_collection.instrument_versions v where study_id=p_study_id and instrument_id=p_instrument_id and version=p_version;
 if not found then raise exception 'Instrument version not found.'; end if; return result;
end; $$;
create function public.collection_get_task_v1(p_study_id uuid,p_task_id uuid,p_revision integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select jsonb_build_object('id',t.id,'research_id',u.research_id,'occasion',o.label,'instrument_id',t.instrument_id,'instrument_version',t.instrument_version,'definition',v.definition,'latest_revision',coalesce((select max(r.revision) from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id),0),'response',(select to_jsonb(r) from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id and (p_revision is null or r.revision=p_revision) order by r.revision desc limit 1)) into result
 from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id) join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id) join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version) where t.study_id=p_study_id and t.id=p_task_id;
 if not found then raise exception 'Collection task not found.'; end if;
 if p_revision is not null and result->'response'='null'::jsonb then raise exception 'Response revision not found.'; end if;
 return result;
end; $$;

revoke all on all tables in schema blindstats_collection from public,anon,authenticated,service_role;
revoke all on all functions in schema blindstats_collection from public,anon,authenticated,service_role;
-- Explicit grants only, including denial to service_role to match v48 private RPC boundary.
do $$ declare f record; begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('collection_register_unit_v1','collection_publish_v1','collection_create_occasion_v1','collection_schedule_v1','collection_record_v1','collection_list_v1','collection_get_instrument_v1','collection_get_task_v1') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  execute format('grant execute on function %s to authenticated',f.signature);
 end loop;
end; $$;
commit;
