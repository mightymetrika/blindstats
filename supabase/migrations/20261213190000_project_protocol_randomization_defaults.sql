-- v55 Implementation 01: optional read-only source projection; no draft creation.
begin;
create function blindstats_protocol.randomization_projection_v1(content jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare plan jsonb; n integer; destinations jsonb; strata jsonb;
begin
 if content->'assignment'->>'status' is distinct from 'specified' or jsonb_typeof(content->'assignment'->'records') is distinct from 'array' then return null; end if;
 select count(*) into n from jsonb_array_elements(content->'assignment'->'records') r where r->>'kind'='assignment';
 if n<>1 then return null; end if;
 select r into plan from jsonb_array_elements(content->'assignment'->'records') r where r->>'kind'='assignment';
 -- Preserve explicit reference order, not the order of condition/member records.
 -- Only manually authored names, never account IDs, contacts, descriptions or notes.
 select coalesce(jsonb_agg(jsonb_build_object('id',ref.id,'kind',entry.r->>'kind','name',entry.r->>'name') order by ref.ordinality),'[]'::jsonb) into destinations
 from jsonb_array_elements_text(coalesce(plan->'values'->'destinations','[]'::jsonb)) with ordinality ref(id,ordinality)
 left join lateral (
  select r from jsonb_array_elements(coalesce(content->'design'->'records','[]'::jsonb)||coalesce(content->'team'->'records','[]'::jsonb)) r
  where r->>'id'=ref.id and r->>'kind' in ('condition','member')
 ) entry on true;
 select coalesce(jsonb_agg(jsonb_build_object('id',r->>'id','name',r->>'name','capacity',r->'values'->'capacity','allocation',r->'values'->'allocation') order by ordinality),'[]'::jsonb) into strata
 from jsonb_array_elements(content->'assignment'->'records') with ordinality x(r,ordinality)
 where r->>'kind'='stratum' and coalesce(r->'values'->'plans','[]'::jsonb) @> jsonb_build_array(plan->>'id');
 return jsonb_build_object('id',plan->>'id','method',plan->'values'->'method','ratio',plan->'values'->'ratio',
  'hasOtherDestinations',coalesce(plan->'values' ? 'otherDestinations',false),'destinations',destinations,'strata',strata);
end; $$;
revoke all on function blindstats_protocol.randomization_projection_v1(jsonb) from public,anon,authenticated,service_role;

create function public.protocol_randomization_defaults_v1(p_study_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d blindstats_protocol.drafts%rowtype; v blindstats_protocol.versions%rowtype; source jsonb; projection jsonb;
begin
 -- This helper locks the Study/membership/capabilities for the read transaction
 -- and applies the existing isolated-analyst rule. Optional denial returns null.
 begin
  perform blindstats_protocol.require_access(p_study_id,'reader',false);
 exception when insufficient_privilege then return null;
 end;
 if not blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.configure')
  or not exists(select 1 from public.studies where id=p_study_id and lifecycle='active')
  or exists(select 1 from blindstats_randomization.workflows where study_id=p_study_id) then return null; end if;
 select * into d from blindstats_protocol.drafts where study_id=p_study_id;
 if found then
  if exists(select 1 from blindstats_protocol.versions where study_id=p_study_id and version=d.base_version and content=d.content) then
   source:=jsonb_build_object('kind','committed','version',d.base_version);
  else
   source:=jsonb_build_object('kind','draft','revision',d.revision,'baseVersion',d.base_version);
  end if;
  projection:=blindstats_protocol.randomization_projection_v1(d.content);
 else
  select * into v from blindstats_protocol.versions where study_id=p_study_id order by version desc limit 1;
  if not found then return null; end if;
  source:=jsonb_build_object('kind','committed','version',v.version);
  projection:=blindstats_protocol.randomization_projection_v1(v.content);
 end if;
 if projection is null then return null; end if;
 return jsonb_build_object('source',source,'assignment',projection);
end; $$;
revoke all on function public.protocol_randomization_defaults_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.protocol_randomization_defaults_v1(uuid) to authenticated;
commit;
