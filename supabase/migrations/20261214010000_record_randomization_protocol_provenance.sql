-- v55 Implementation 02: optional, immutable initialization evidence.
-- No changes to the existing activation function or certificate/commitment format.
begin;
alter function blindstats_protocol.randomization_projection_v1(jsonb) stable;

create table blindstats_randomization.protocol_provenance (
 workflow_id uuid primary key references blindstats_randomization.workflows(id) on delete restrict,
 evidence jsonb not null check(jsonb_typeof(evidence)='object' and octet_length(evidence::text)<=262144)
);
alter table blindstats_randomization.protocol_provenance enable row level security;
revoke all on table blindstats_randomization.protocol_provenance from public,anon,authenticated,service_role;
create trigger immutable_record before update or delete on blindstats_randomization.protocol_provenance
 for each row execute function blindstats_randomization.immutable();

-- Explicit actor is only available inside trusted server functions. Match the
-- existing Protocol reader's Study/membership/capability locks and role test.
create function blindstats_protocol.randomization_access_v1(s uuid,u uuid) returns boolean
language plpgsql set search_path='' as $$
begin
 if u is null then return false; end if;
 perform 1 from public.studies where id=s for share;
 if not found then return false; end if;
 perform 1 from public.study_memberships where study_id=s and user_id=u for share;
 if not found then return false; end if;
 perform 1 from public.study_capabilities where study_id=s and user_id=u order by capability for share;
 return blindstats_protocol.access_level(s,u) in ('administrator','editor','reader')
  and blindstats_randomization.allowed(s,u,'randomization.configure');
end; $$;
revoke all on function blindstats_protocol.randomization_access_v1(uuid,uuid) from public,anon,authenticated,service_role;

-- Verify the original source, not the latest convenient substitute. Committed
-- versions are immutable. Mutable draft evidence must still be the same revision
-- AND classification (a commitment after initialization invalidates draft evidence).
create function blindstats_protocol.randomization_source_v1(s uuid,u uuid,source jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare d blindstats_protocol.drafts%rowtype; c jsonb; projection jsonb;
begin
 if not blindstats_protocol.randomization_access_v1(s,u) then return null; end if;
 if not exists(select 1 from public.studies where id=s and lifecycle='active')
  or exists(select 1 from blindstats_randomization.workflows where study_id=s) then return null; end if;
 if source->>'kind'='committed' then
  select content into c from blindstats_protocol.versions where study_id=s
   and source=jsonb_build_object('kind','committed','version',version);
  if not found then return null; end if;
 elsif source->>'kind'='draft' then
  select * into d from blindstats_protocol.drafts where study_id=s;
  if not found or source is distinct from jsonb_build_object('kind','draft','revision',d.revision,'baseVersion',d.base_version) then return null; end if;
  if exists(select 1 from blindstats_protocol.versions where study_id=s and version=d.base_version and content=d.content) then return null; end if;
  c:=d.content;
 else return null; end if;
 projection:=blindstats_protocol.randomization_projection_v1(c);
 if projection is null then return null; end if;
 return jsonb_build_object('source',source,'assignment',projection);
end; $$;
revoke all on function blindstats_protocol.randomization_source_v1(uuid,uuid,jsonb) from public,anon,authenticated,service_role;

create function public.get_randomization_protocol_source_v1(p_study_id uuid,p_source jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 return blindstats_protocol.randomization_source_v1(p_study_id,auth.uid(),p_source);
end; $$;
revoke all on function public.get_randomization_protocol_source_v1(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.get_randomization_protocol_source_v1(uuid,jsonb) to authenticated;

-- The trusted Node route validates the signed initialization reference and
-- independently rederives mapped fields from the exact projection. The service
-- wrapper verifies that projection again while holding the activation Study lock.
-- The projection is never persisted; only the mapped fields and source identity.
create function public.activate_randomization_with_protocol_v1(
 p_study_id uuid,p_actor_id uuid,p_workflow_id uuid,p_plan jsonb,p_sequences jsonb,p_salt text,p_projection jsonb,p_provenance jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare eligible boolean:=false; original jsonb; result jsonb;
begin
 perform 1 from public.studies where id=p_study_id and lifecycle='active' for update;
 if not found or not blindstats_randomization.allowed(p_study_id,p_actor_id,'randomization.configure') then
  raise insufficient_privilege using message='Randomization activation not authorized.';
 end if;
 -- Never attach evidence to an existing activation (including ambiguous retries).
 if not exists(select 1 from blindstats_randomization.workflows where study_id=p_study_id or id=p_workflow_id)
  and jsonb_typeof(p_provenance)='object' and octet_length(p_provenance::text)<=262144
  and (p_provenance - 'source' - 'assignmentId' - 'mappingVersion' - 'mapped')='{}'::jsonb
  and p_provenance->>'mappingVersion'='blindstats.protocol.randomization.v1'
  and jsonb_typeof(p_provenance->'mapped')='object' and p_provenance->'mapped'<>'{}'::jsonb then
  original:=blindstats_protocol.randomization_source_v1(p_study_id,p_actor_id,p_provenance->'source');
  eligible:=original is not null and original=p_projection and original#>>'{assignment,id}'=p_provenance->>'assignmentId';
 end if;
 result:=public.activate_randomization_v1(p_study_id,p_actor_id,p_workflow_id,p_plan,p_sequences,p_salt);
 if eligible then
  insert into blindstats_randomization.protocol_provenance(workflow_id,evidence) values(p_workflow_id,p_provenance);
 end if;
 return result;
end; $$;
revoke all on function public.activate_randomization_with_protocol_v1(uuid,uuid,uuid,jsonb,jsonb,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.activate_randomization_with_protocol_v1(uuid,uuid,uuid,jsonb,jsonb,text,jsonb,jsonb) to service_role;

-- Separate read; ordinary workflow, certificate and assignment reads unchanged.
-- Archived Studies retain their existing authorized read-only behavior.
create function public.get_randomization_protocol_provenance_v1(p_study_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not blindstats_protocol.randomization_access_v1(p_study_id,auth.uid()) then return null; end if;
 select p.evidence into result from blindstats_randomization.protocol_provenance p
 join blindstats_randomization.workflows w on w.id=p.workflow_id where w.study_id=p_study_id;
 return result;
end; $$;
revoke all on function public.get_randomization_protocol_provenance_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_randomization_protocol_provenance_v1(uuid) to authenticated;
commit;
