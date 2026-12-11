-- v53: private, optional, versioned research planning. No existing workflow is gated.
begin;
alter table public.study_capabilities drop constraint study_capabilities_value_valid;
alter table public.study_capabilities add constraint study_capabilities_value_valid check (capability in (
 'study.manage','membership.manage','capability.manage','blinding.configure','blinding.create',
 'analysis.lock','unblinding.request','unblinding.authorize','unblinded.receive','audit.view',
 'randomization.configure','randomization.assign','randomization.release','randomization.reveal','randomization.review','collection.enter','disclosure.manage','protocol.view','protocol.edit'));
create schema blindstats_protocol;
revoke all on schema blindstats_protocol from public,anon,authenticated,service_role;
create table blindstats_protocol.drafts (
 study_id uuid primary key references public.studies(id) on delete restrict,
 revision integer not null check(revision>0), base_version integer not null default 0 check(base_version>=0),
 content jsonb not null, updated_at timestamptz not null default clock_timestamp(), updated_by uuid not null
);
create table blindstats_protocol.versions (
 study_id uuid not null references public.studies(id) on delete restrict,
 version integer not null check(version between 1 and 100), base_version integer not null check(base_version=version-1),
 schema_version integer not null default 1 check(schema_version=1), content jsonb not null,
 committed_at timestamptz not null default clock_timestamp(), committed_by uuid not null,
 reason text not null check(char_length(reason)<=1000 and (version=1 or char_length(btrim(reason))>0)),
 primary key(study_id,version)
);
create table blindstats_protocol.events (
 study_id uuid not null references public.studies(id) on delete restrict,
 id uuid not null default gen_random_uuid(), kind text not null check(kind in ('deviation','milestone')),
 title text not null check(char_length(btrim(title)) between 1 and 200), detail text not null check(char_length(btrim(detail)) between 1 and 4000),
 occurred_on date check(occurred_on is null or (isfinite(occurred_on) and occurred_on between '0001-01-01' and '9999-12-31')),
 recorded_at timestamptz not null default clock_timestamp(), recorded_by uuid not null,
 version integer, primary key(study_id,id), foreign key(study_id,version) references blindstats_protocol.versions(study_id,version),
 check(kind='milestone' or version is not null)
);
alter table blindstats_protocol.drafts enable row level security;
alter table blindstats_protocol.versions enable row level security;
alter table blindstats_protocol.events enable row level security;
revoke all on all tables in schema blindstats_protocol from public,anon,authenticated,service_role;
create function blindstats_protocol.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Committed protocol versions and recorded events are immutable.'; end; $$;
create trigger immutable_version before update or delete on blindstats_protocol.versions for each row execute function blindstats_protocol.immutable();
create trigger immutable_event before update or delete on blindstats_protocol.events for each row execute function blindstats_protocol.immutable();

-- Exact same role test as the UI. A creator with all operational roles is not an isolated analyst.
create function blindstats_protocol.access_level(s uuid,u uuid) returns text language sql stable set search_path='' as $$
 with caps as (select coalesce(array_agg(capability),'{}'::text[]) as c from public.study_capabilities where study_id=s and user_id=u)
 select case when u is null or not exists(select 1 from public.study_memberships where study_id=s and user_id=u) then 'none'
 when c && array['analysis.lock','unblinding.request','unblinded.receive'] and not c @> array['blinding.configure','blinding.create','unblinding.authorize'] then 'restricted'
 when c @> array['study.manage','membership.manage','capability.manage'] then 'administrator'
 when 'protocol.edit'=any(c) then 'editor' when 'protocol.view'=any(c) then 'reader' else 'none' end from caps;
$$;
create function blindstats_protocol.require_access(s uuid,needed text,writing boolean) returns text language plpgsql set search_path='' as $$
declare life text; access text;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Protocol access denied.'; end if;
 if writing then select lifecycle into life from public.studies where id=s for update;
 else select lifecycle into life from public.studies where id=s for share; end if;
 if not found then raise insufficient_privilege using message='Protocol access denied.'; end if;
 perform 1 from public.study_memberships where study_id=s and user_id=auth.uid() for share;
 if not found then raise insufficient_privilege using message='Protocol access denied.'; end if;
 perform 1 from public.study_capabilities where study_id=s and user_id=auth.uid() order by capability for share;
 access:=blindstats_protocol.access_level(s,auth.uid());
 if access not in ('administrator','editor','reader') or (needed='administrator' and access<>'administrator') or (needed='editor' and access='reader') then raise insufficient_privilege using message='Protocol access denied.'; end if;
 if writing and life<>'active' then raise invalid_parameter_value using message='Study is archived.'; end if;
 return access;
end; $$;
-- Direct capability grants must obey the same administrator and analyst restrictions.
create function blindstats_protocol.guard_grant() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.capability in ('protocol.view','protocol.edit') then
  perform blindstats_protocol.require_access(new.study_id,'administrator',true);
  if blindstats_protocol.access_level(new.study_id,new.user_id) in ('restricted','administrator') then raise insufficient_privilege using message='Protocol delegation unavailable for this account.'; end if;
  new.created_at:=clock_timestamp(); new.granted_by:=auth.uid();
 end if;
 return new;
end; $$;
create trigger guard_protocol_grant before insert on public.study_capabilities for each row execute function blindstats_protocol.guard_grant();

create function blindstats_protocol.validate_content(d jsonb) returns void language plpgsql immutable set search_path='' as $$
declare spec constant jsonb := '{"background":["rationale"],"questions":["questions","hypotheses"],"design":["design"],"population":["population","recruitment","sample"],"team":["roles"],"assignment":["plan"],"collection":["outcomes","instruments","occasions"],"blinding":["strategy"],"analysis":["approach","decisions"],"ethics":["governance"],"reporting":["reporting"]}'::jsonb; k text; f text; entry jsonb; fields jsonb; val text; filled boolean;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>32768 then raise invalid_parameter_value using message='Invalid or oversized protocol.'; end if;
 if (select count(*) from jsonb_object_keys(d))<>(select count(*) from jsonb_object_keys(spec)) then raise invalid_parameter_value using message='Invalid protocol sections.'; end if;
 for k in select jsonb_object_keys(spec) loop
  entry:=d->k; fields:=entry->'fields';
  if jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(fields) is distinct from 'object' or coalesce(entry->>'status','') not in ('unspecified','specified','not_applicable') then raise invalid_parameter_value using message='Invalid protocol section.'; end if;
  if (select count(*) from jsonb_object_keys(entry))<>2 or (select count(*) from jsonb_object_keys(fields))<>jsonb_array_length(spec->k) then raise invalid_parameter_value using message='Invalid protocol fields.'; end if;
  filled:=false;
  for f in select jsonb_array_elements_text(spec->k) loop
   if jsonb_typeof(fields->f) is distinct from 'string' then raise invalid_parameter_value using message='Invalid protocol text.'; end if;
   val:=fields->>f;
   if char_length(val)>4000 then raise invalid_parameter_value using message='Protocol field exceeds 4000 characters.'; end if;
   if val ~ '[^[:space:]]' then filled:=true; end if;
   if entry->>'status'<>'specified' and val<>'' then raise invalid_parameter_value using message='Unspecified and not-applicable sections must have empty fields.'; end if;
  end loop;
  if entry->>'status'='specified' and not filled then raise invalid_parameter_value using message='Enter some content for each specified section.'; end if;
 end loop;
end; $$;
create function public.protocol_save_v1(p_study_id uuid,p_revision integer,p_content jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare current_d blindstats_protocol.drafts%rowtype; next_revision integer;
begin
 perform blindstats_protocol.require_access(p_study_id,'editor',true);
 perform blindstats_protocol.validate_content(p_content);
 select * into current_d from blindstats_protocol.drafts where study_id=p_study_id;
 if p_revision is distinct from coalesce(current_d.revision,0) then raise serialization_failure using message='Protocol draft changed. Reload before saving.'; end if;
 if current_d.content=p_content then return current_d.revision; end if;
 next_revision:=coalesce(current_d.revision,0)+1;
 insert into blindstats_protocol.drafts(study_id,revision,base_version,content,updated_by) values(p_study_id,next_revision,coalesce(current_d.base_version,0),p_content,auth.uid())
 on conflict(study_id) do update set revision=excluded.revision,content=excluded.content,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 return next_revision;
end; $$;
create function public.protocol_commit_v1(p_study_id uuid,p_revision integer,p_reason text) returns integer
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
 insert into blindstats_protocol.versions(study_id,version,base_version,content,committed_by,reason) values(p_study_id,v,d.base_version,d.content,auth.uid(),r);
 update blindstats_protocol.drafts set base_version=v,revision=revision+1,updated_at=clock_timestamp(),updated_by=auth.uid() where study_id=p_study_id;
 return v;
end; $$;
create function public.protocol_record_v1(p_study_id uuid,p_kind text,p_title text,p_detail text,p_occurred_on date,p_version integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare event_id uuid;
begin
 perform blindstats_protocol.require_access(p_study_id,'editor',true);
 if p_kind is null or p_kind not in ('milestone','deviation') or p_title is null or p_detail is null or char_length(btrim(p_title)) not between 1 and 200 or char_length(btrim(p_detail)) not between 1 and 4000 or p_title !~ '[^[:space:]]' or p_detail !~ '[^[:space:]]' then raise invalid_parameter_value using message='Enter a title and description.'; end if;
 if p_occurred_on is not null and (not isfinite(p_occurred_on) or p_occurred_on>(clock_timestamp() at time zone 'UTC')::date+1 or p_occurred_on<'0001-01-01') then raise invalid_parameter_value using message='Enter a valid past or current occurrence date.'; end if;
 if (p_kind='deviation' and p_version is null) or (p_version is not null and not exists(select 1 from blindstats_protocol.versions where study_id=p_study_id and version=p_version)) then raise invalid_parameter_value using message='Select a committed version from this Study.'; end if;
 if (select count(*) from blindstats_protocol.events where study_id=p_study_id)>=500 then raise invalid_parameter_value using message='Protocol event limit reached (500).'; end if;
 insert into blindstats_protocol.events(study_id,kind,title,detail,occurred_on,recorded_by,version) values(p_study_id,p_kind,btrim(p_title),btrim(p_detail),p_occurred_on,auth.uid(),p_version) returning id into event_id;
 return event_id;
end; $$;
create function public.protocol_set_access_v1(p_study_id uuid,p_user_id uuid,p_access text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform blindstats_protocol.require_access(p_study_id,'administrator',true);
 if p_access is null or p_access not in ('none','reader','editor') or p_user_id is null or not exists(select 1 from public.study_memberships where study_id=p_study_id and user_id=p_user_id) or blindstats_protocol.access_level(p_study_id,p_user_id)='administrator' then raise invalid_parameter_value using message='Select an eligible Study member.'; end if;
 if p_access<>'none' and blindstats_protocol.access_level(p_study_id,p_user_id)='restricted' then raise insufficient_privilege using message='Blinded analyst access is restricted.'; end if;
 delete from public.study_capabilities where study_id=p_study_id and user_id=p_user_id and capability in ('protocol.view','protocol.edit');
 if p_access<>'none' then insert into public.study_capabilities(study_id,user_id,capability) values(p_study_id,p_user_id,case when p_access='editor' then 'protocol.edit' else 'protocol.view' end); end if;
end; $$;

-- Viewer-specific live references, never persisted in the shared protocol.
-- Only current roster membership, authorized workflow timestamps; no participant or allocation data.
create function blindstats_protocol.observations(s uuid) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb:='[]'; t timestamptz; ref text;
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
-- Bounded complete history; no silent truncation. The UI progressively displays history.
create function public.protocol_get_v1(p_study_id uuid) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare access text; result jsonb; s public.studies%rowtype;
begin
 access:=blindstats_protocol.require_access(p_study_id,'reader',false);
 select * into s from public.studies where id=p_study_id;
 select jsonb_build_object('study_name',s.name,'protection',s.file_protection,'admin',access='administrator','edit',access in ('administrator','editor'),'archived',s.lifecycle<>'active','observed_at',clock_timestamp(),
 'draft',(select to_jsonb(d)-'study_id' from blindstats_protocol.drafts d where study_id=p_study_id),
 'versions',coalesce((select jsonb_agg(to_jsonb(v)-'study_id' order by v.version desc) from blindstats_protocol.versions v where study_id=p_study_id),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e)-'study_id' order by e.recorded_at desc,e.id) from blindstats_protocol.events e where study_id=p_study_id),'[]'),
 'observations',blindstats_protocol.observations(p_study_id),
 'members',case when access='administrator' then coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(p.display_name),''),u.email,'Study member '||left(m.user_id::text,8)),'access',blindstats_protocol.access_level(p_study_id,m.user_id)) order by coalesce(p.display_name,u.email,''),m.user_id) from public.study_memberships m join auth.users u on u.id=m.user_id left join public.profiles p on p.user_id=m.user_id where m.study_id=p_study_id),'[]') else '[]'::jsonb end) into result;
 return result;
end; $$;
revoke all on all functions in schema blindstats_protocol from public,anon,authenticated,service_role;
revoke all on function public.protocol_get_v1(uuid),public.protocol_save_v1(uuid,integer,jsonb),public.protocol_commit_v1(uuid,integer,text),public.protocol_record_v1(uuid,text,text,text,date,integer),public.protocol_set_access_v1(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.protocol_get_v1(uuid),public.protocol_save_v1(uuid,integer,jsonb),public.protocol_commit_v1(uuid,integer,text),public.protocol_record_v1(uuid,text,text,text,date,integer),public.protocol_set_access_v1(uuid,uuid,text) to authenticated;
commit;
