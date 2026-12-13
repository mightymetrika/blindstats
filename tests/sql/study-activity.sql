-- Development operator only. All synthetic fixtures roll back on success.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; workflow uuid:=gen_random_uuid(); instrument uuid:=gen_random_uuid();
 result jsonb; d jsonb:='{"background":{"status":"unspecified","fields":{"rationale":""}},"questions":{"status":"unspecified","fields":{"questions":"","hypotheses":""}},"design":{"status":"unspecified","fields":{"design":""}},"population":{"status":"unspecified","fields":{"population":"","recruitment":"","sample":""}},"team":{"status":"unspecified","fields":{"roles":""}},"assignment":{"status":"unspecified","fields":{"plan":""}},"collection":{"status":"unspecified","fields":{"outcomes":"","instruments":"","occasions":""}},"blinding":{"status":"unspecified","fields":{"strategy":""}},"analysis":{"status":"unspecified","fields":{"approach":"","decisions":""}},"ethics":{"status":"unspecified","fields":{"governance":""}},"reporting":{"status":"unspecified","fields":{"reporting":""}}}'::jsonb;
 original jsonb;
 instrument_definition jsonb:='{"schemaVersion":1,"title":"Synthetic private instrument","items":[{"id":"score","label":"Score","type":"integer"}]}';
 rpc text:='public.get_study_activity_v1(uuid)';
begin
 begin
  if has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE') or not has_function_privilege('authenticated',rpc,'EXECUTE') then raise exception 'Invalid activity RPC grants'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) x;
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Activity '||a); select id into s from public.studies where name='[INTEGRATION TEST] Activity '||a;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Other activity '||a,'recipient_e2ee_v1'); select id into other from public.studies where name='[INTEGRATION TEST] Other activity '||a;
  insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
  original:=jsonb_set(jsonb_set(d,'{design,status}','"specified"'),'{design,fields,design}','"PRIVATE PROTOCOL CONTENT"');
  if public.protocol_save_v1(s,0,original)<>1 then raise exception 'Protocol draft fixture creation failed'; end if;
  if public.protocol_commit_v1(s,1,'')<>1 then raise exception 'Protocol commitment fixture creation failed'; end if;
  perform public.collection_publish_v1(s,instrument,0,instrument_definition);
  insert into public.study_capabilities(study_id,user_id,capability) values(s,a,'randomization.configure') on conflict do nothing;
  execute 'reset role';
  perform public.activate_randomization_v1(s,a,workflow,
   '{"engineVersion":"blindstats.randomization.v1","armIds":["synthetic_private_arm_a","synthetic_private_arm_b"],"method":{"kind":"complete"},"strata":[{"id":"all","capacity":2,"fixedCounts":[1,1]}]}'::jsonb,
   '[{"stratumId":"all","armIds":["synthetic_private_arm_a","synthetic_private_arm_b"]}]'::jsonb,repeat('a',64));
  execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>6 or (select count(distinct e->>'kind') from jsonb_array_elements(result) e)<>4 then raise exception 'Administrator projection missing expected event types'; end if;
  if exists(select 1 from jsonb_array_elements(result) e where e - 'kind' - 'occurred_at' <> '{}'::jsonb or e->>'occurred_at' is null or e->>'kind' is null) then raise exception 'Activity payload contains non-allowlisted fields'; end if;
  if exists(select 1 from (select (e->>'occurred_at')::timestamptz as t,lag((e->>'occurred_at')::timestamptz) over(order by ord) as previous from jsonb_array_elements(result) with ordinality as r(e,ord)) q where t>previous) then raise exception 'Activity not newest first'; end if;
  if jsonb_array_length(public.get_study_activity_v1(other))<>1 or public.get_study_activity_v1(other)->0->>'kind'<>'member_added' then raise exception 'Other Study received unrelated activity'; end if;
  -- Ordinary member gets current membership only, even though all workflow fixtures exist.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>3 or exists(select 1 from jsonb_array_elements(result) e where e->>'kind'<>'member_added') then raise exception 'Ordinary member received workflow metadata'; end if;
  begin perform public.get_study_activity_v1(other); raise exception 'Cross-Study access allowed'; exception when insufficient_privilege then null; end;
  -- Delegate protocol to b and randomization review plus scoped collection entry to c.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.protocol_set_access_v1(s,b,'reader');
  insert into public.study_capabilities(study_id,user_id,capability) values(s,c,'randomization.review'),(s,c,'collection.enter');
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>4 or not exists(select 1 from jsonb_array_elements(result) e where e->>'kind'='protocol_committed') or exists(select 1 from jsonb_array_elements(result) e where e->>'kind' not in ('member_added','protocol_committed')) then raise exception 'Protocol reader projection wrong'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>4 or not exists(select 1 from jsonb_array_elements(result) e where e->>'kind'='randomization_activated') or exists(select 1 from jsonb_array_elements(result) e where e->>'kind' not in ('member_added','randomization_activated')) then raise exception 'Delegated randomization or collection boundary wrong'; end if;
  -- Retained workflow grants must not expose feed metadata after an analyst transition.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'analysis.lock'),(s,c,'analysis.lock');
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>3 or exists(select 1 from jsonb_array_elements(result) e where e->>'kind'<>'member_added') then raise exception 'Analyst retained protocol metadata'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>3 or exists(select 1 from jsonb_array_elements(result) e where e->>'kind'<>'member_added') then raise exception 'Analyst retained operational metadata'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',outsider::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.get_study_activity_v1(s); raise exception 'Outsider access allowed'; exception when insufficient_privilege then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  delete from public.study_memberships where study_id=s and user_id=b;
  update public.studies set lifecycle='archived' where id=s;
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>5 then raise exception 'Archived projection or current membership semantics wrong'; end if;
  -- Seed additional synthetic committed records as operator only, solely to test the 20-event cap.
  execute 'reset role';
  insert into blindstats_protocol.versions(study_id,version,base_version,schema_version,content,committed_at,committed_by,reason)
  select s,i,i-1,1,original,clock_timestamp()+i*interval '1 second',a,'Synthetic fixture' from generate_series(2,25) i;
  execute 'set local role authenticated';
  result:=public.get_study_activity_v1(s);
  if jsonb_array_length(result)<>20 or exists(select 1 from jsonb_array_elements(result) e where e->>'kind'<>'protocol_committed') then raise exception 'Recent event limit wrong'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.get_study_activity_v1(s); raise exception 'Revoked member access allowed'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V54 STUDY ACTIVITY SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
