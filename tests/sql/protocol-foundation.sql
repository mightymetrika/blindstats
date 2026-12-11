-- Development operator only; all synthetic records roll back even on success.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); s uuid; other uuid; workflow uuid:=gen_random_uuid(); instrument uuid:=gen_random_uuid(); unit_id uuid; occasion_id uuid; task_id uuid; result jsonb; event_id uuid; rpc text;
 d jsonb:='{"background":{"status":"unspecified","fields":{"rationale":""}},"questions":{"status":"unspecified","fields":{"questions":"","hypotheses":""}},"design":{"status":"unspecified","fields":{"design":""}},"population":{"status":"unspecified","fields":{"population":"","recruitment":"","sample":""}},"team":{"status":"unspecified","fields":{"roles":""}},"assignment":{"status":"unspecified","fields":{"plan":""}},"collection":{"status":"unspecified","fields":{"outcomes":"","instruments":"","occasions":""}},"blinding":{"status":"unspecified","fields":{"strategy":""}},"analysis":{"status":"unspecified","fields":{"approach":"","decisions":""}},"ethics":{"status":"unspecified","fields":{"governance":""}},"reporting":{"status":"unspecified","fields":{"reporting":""}}}'::jsonb; original jsonb; amended jsonb;
 instrument_definition jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"}]}';
begin
 begin
  foreach rpc in array array['public.protocol_get_v1(uuid)','public.protocol_save_v1(uuid,integer,jsonb)','public.protocol_commit_v1(uuid,integer,text)','public.protocol_record_v1(uuid,text,text,text,date,integer)','public.protocol_set_access_v1(uuid,uuid,text)'] loop
   if has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE') or not has_function_privilege('authenticated',rpc,'EXECUTE') then raise exception 'Invalid protocol RPC grants: %',rpc; end if;
  end loop;
  if has_schema_privilege('authenticated','blindstats_protocol','USAGE') or has_schema_privilege('anon','blindstats_protocol','USAGE') or has_schema_privilege('service_role','blindstats_protocol','USAGE') then raise exception 'Private schema exposed'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) x;
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Protocol '||a); select id into s from public.studies where name='[INTEGRATION TEST] Protocol '||a;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Encrypted protocol '||a,'recipient_e2ee_v1'); select id into other from public.studies where name='[INTEGRATION TEST] Encrypted protocol '||a;
  insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
  result:=public.protocol_get_v1(s);
  if result->'draft' is distinct from 'null'::jsonb or result->'versions' is distinct from '[]'::jsonb or result->>'admin'<>'true' then raise exception 'Unexpected empty workspace'; end if;
  original:=jsonb_set(jsonb_set(d,'{design,status}','"specified"'),'{design,fields,design}','"Single-group study"');
  original:=jsonb_set(jsonb_set(original,'{assignment,status}','"specified"'),'{assignment,fields,plan}','"Randomize to collectors"');
  original:=jsonb_set(original,'{ethics,status}','"not_applicable"');
  begin perform public.protocol_save_v1(s,0,jsonb_set(d,'{analysis,status}','"specified"')); raise exception 'Blank specified section accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.protocol_save_v1(s,0,jsonb_set(d,'{analysis,fields,approach}','"Hidden text"')); raise exception 'Hidden text accepted'; exception when invalid_parameter_value then null; end;
  if public.protocol_save_v1(s,0,original)<>1 then raise exception 'Initial draft save failed'; end if;
  begin perform public.protocol_save_v1(s,0,original); raise exception 'Stale revision accepted'; exception when serialization_failure then null; end;
  if public.protocol_commit_v1(s,1,'')<>1 then raise exception 'First commitment failed'; end if;
  begin perform public.protocol_commit_v1(s,1,''); raise exception 'Stale commitment accepted'; exception when serialization_failure then null; end;
  if public.protocol_save_v1(other,0,original)<>1 or public.protocol_commit_v1(other,1,'')<>1 then raise exception 'Recipient-only protocol unavailable'; end if;
  -- Ordinary Study membership alone does not grant protocol access.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.protocol_get_v1(s); raise exception 'Ordinary member read protocol'; exception when insufficient_privilege then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.protocol_set_access_v1(s,b,'editor'); perform public.protocol_set_access_v1(s,c,'reader');
  -- Construct real collection records through existing RPCs; only metadata can surface.
  unit_id:=public.collection_register_unit_v1(s,'synthetic_unit','participant');
  perform public.collection_publish_v1(s,instrument,0,instrument_definition);
  occasion_id:=public.collection_create_occasion_v1(s,'Baseline');
  task_id:=public.collection_schedule_v1(s,unit_id,occasion_id,instrument,1);
  perform public.collection_record_v1(s,task_id,0,'{"score":{"state":"observed","value":731}}');
  insert into public.study_capabilities(study_id,user_id,capability) values(s,a,'randomization.configure') on conflict do nothing;
  execute 'reset role';
  -- Activate a valid two-unit plan through the trusted activation boundary.
  -- The existing membership capacity trigger must remain active.
  perform public.activate_randomization_v1(s,a,workflow,
   '{"engineVersion":"blindstats.randomization.v1","armIds":["synthetic_private_arm_a","synthetic_private_arm_b"],"method":{"kind":"complete"},"strata":[{"id":"all","capacity":2,"fixedCounts":[1,1]}]}'::jsonb,
   '[{"stratumId":"all","armIds":["synthetic_private_arm_a","synthetic_private_arm_b"]}]'::jsonb,repeat('a',64));
  execute 'set local role authenticated';
  result:=public.protocol_get_v1(s);
  if not exists(select 1 from jsonb_array_elements(result->'observations') o where o->>'kind'='first_response') or not exists(select 1 from jsonb_array_elements(result->'observations') o where o->>'kind'='instrument_publication') or not exists(select 1 from jsonb_array_elements(result->'observations') o where o->>'kind'='assignment_activation') then raise exception 'Missing authorized observations'; end if;
  if result::text like '%synthetic_private_arm_%' or result::text like '%'||repeat('a',64)||'%' or result::text like '%commitment_preimage%' or result::text like '%synthetic_unit%' or result::text like '%"answers"%' then raise exception 'Operational secret or participant record exposed'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  result:=public.protocol_get_v1(s);
  if result->>'edit'<>'true' or result->>'admin'<>'false' or result->'members' is distinct from '[]'::jsonb or exists(select 1 from jsonb_array_elements(result->'observations') o where o->>'kind'<>'team_member') then raise exception 'Editor access or provenance boundary wrong'; end if;
  begin perform public.protocol_get_v1(other); raise exception 'Cross-Study read'; exception when insufficient_privilege then null; end;
  begin perform public.protocol_commit_v1(s,2,''); raise exception 'Editor committed'; exception when insufficient_privilege then null; end;
  amended:=jsonb_set(jsonb_set(original,'{analysis,status}','"specified"'),'{analysis,fields,approach}','"Descriptive analysis"');
  if public.protocol_save_v1(s,2,amended)<>3 then raise exception 'Editor save failed'; end if;
  event_id:=public.protocol_record_v1(s,'deviation','Recruitment changed','Synthetic departure',current_date,1);
  if event_id is null then raise exception 'Deviation missing'; end if;
  begin perform public.protocol_record_v1(s,'deviation','Bad link','Test',null,99); raise exception 'Unknown version accepted'; exception when invalid_parameter_value then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
  if public.protocol_get_v1(s)->>'edit'<>'false' then raise exception 'Reader edit access'; end if;
  begin perform public.protocol_save_v1(s,3,amended); raise exception 'Reader saved'; exception when insufficient_privilege then null; end;
  begin perform public.protocol_record_v1(s,'milestone','Unauthorized','Test',null,null); raise exception 'Reader recorded event'; exception when insufficient_privilege then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.protocol_commit_v1(s,3,''); raise exception 'Missing amendment reason accepted'; exception when invalid_parameter_value then null; end;
  if public.protocol_commit_v1(s,3,'Clarification')<>2 then raise exception 'Amendment commitment failed'; end if;
  result:=public.protocol_get_v1(s);
  if result->'versions'->1->'content' is distinct from original or result->'versions'->0->'content' is distinct from amended or result->'versions'->0->>'reason'<>'Clarification' then raise exception 'Version history corrupted'; end if;
  begin perform public.protocol_commit_v1(s,4,'No changes'); raise exception 'Duplicate content commitment accepted'; exception when invalid_parameter_value then null; end;
  -- A role transition blocks retained protocol permissions, and explicit grants cannot restore them.
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'analysis.lock');
  begin perform public.protocol_set_access_v1(s,b,'reader'); raise exception 'Analyst protocol delegation accepted'; exception when insufficient_privilege then null; end;
  begin insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'protocol.view'); raise exception 'Direct analyst protocol grant accepted'; exception when insufficient_privilege then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.protocol_get_v1(s); raise exception 'Analyst with retained grant read protocol'; exception when insufficient_privilege then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',outsider::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.protocol_get_v1(s); raise exception 'Outsider read protocol'; exception when insufficient_privilege then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.protocol_set_access_v1(s,c,'none');
  update public.studies set lifecycle='archived' where id=s;
  if public.protocol_get_v1(s)->>'archived'<>'true' then raise exception 'Archived read missing'; end if;
  begin perform public.protocol_save_v1(s,4,amended); raise exception 'Archived write accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.protocol_record_v1(s,'milestone','Archived','Test',null,null); raise exception 'Archived event accepted'; exception when invalid_parameter_value then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.protocol_get_v1(s); raise exception 'Revoked reader retained access'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  begin update blindstats_protocol.versions set reason='Tampered' where study_id=s; raise exception using errcode='XX000',message='Committed version mutable'; exception when sqlstate 'P0001' then null; end;
  begin delete from blindstats_protocol.events where study_id=s; raise exception using errcode='XX000',message='Recorded event mutable'; exception when sqlstate 'P0001' then null; end;
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then raise notice 'V53 PROTOCOL FOUNDATION SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
