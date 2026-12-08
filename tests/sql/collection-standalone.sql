-- Development operator only. All synthetic research/account rows roll back.
-- Sequences may advance (PostgreSQL sequences are nontransactional).
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); s uuid; other uuid; encrypted uuid;
 ins uuid:=gen_random_uuid(); scratch uuid:=gen_random_uuid(); u uuid; o uuid; t1 uuid; t2 uuid; o2 uuid;
 rev integer; rev2 integer; usage0 bigint; usage1 bigint; snapshot jsonb; got jsonb;
 d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"}]}';
 blank jsonb:='{"schemaVersion":1,"title":"","items":[{"id":"score","label":"","type":"integer"}]}';
 ans jsonb:='{"score":{"state":"observed","value":0}}';
 corrected jsonb:='{"score":{"state":"observed","value":2}}';
begin
 begin
  if has_schema_privilege('authenticated','blindstats_collection','USAGE') or has_table_privilege('authenticated','blindstats_collection.drafts','SELECT') or has_table_privilege('service_role','blindstats_collection.task_grants','SELECT') or has_function_privilege('anon','public.collection_export_v1(uuid,uuid,integer,uuid,text)','EXECUTE') or has_function_privilege('service_role','public.collection_grant_task_v1(uuid,uuid,text)','EXECUTE') then raise exception 'Private collection boundary too broad'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{}'),(b,b::text||'@example.invalid','authenticated','authenticated','{}'),(c,c::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Standalone '||a::text);
  select id into s from public.studies where name='[INTEGRATION TEST] Standalone '||a::text;
  insert into public.studies(name) values('[INTEGRATION TEST] Other standalone '||a::text);
  select id into other from public.studies where name='[INTEGRATION TEST] Other standalone '||a::text;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Encrypted standalone '||a::text,'recipient_e2ee_v1');
  select id into encrypted from public.studies where name='[INTEGRATION TEST] Encrypted standalone '||a::text;
  usage0:=(public.get_my_collection_usage_v1()->>'usedBytes')::bigint;
  if (public.get_my_collection_usage_v1()->>'limitBytes')::bigint<>26214400 then raise exception 'Unexpected Free allowance'; end if;
  rev:=public.collection_save_draft_v1(s,ins,0,0,blank);
  usage1:=(public.get_my_collection_usage_v1()->>'usedBytes')::bigint;
  if usage1-usage0<>1024+octet_length(blank::text) or public.collection_get_draft_v1(s,ins)->'definition'<>blank then raise exception 'Draft persistence/accounting failed'; end if;
  if public.collection_save_draft_v1(s,ins,0,rev,blank)<>rev or (public.get_my_collection_usage_v1()->>'usedBytes')::bigint<>usage1 then raise exception 'Identical save charged again'; end if;
  rev2:=public.collection_save_draft_v1(s,ins,0,rev,d);
  if rev2=rev or (public.get_my_collection_usage_v1()->>'usedBytes')::bigint-usage0<>1024+octet_length(d::text) then raise exception 'Draft replacement accounting failed'; end if;
  begin
   perform public.collection_save_draft_v1(s,ins,0,rev,blank);
   raise exception using errcode='XX000',message='Stale draft overwrite';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_publish_v1(s,ins,0,d);
   raise exception using errcode='XX000',message='Legacy publication bypassed draft revision';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_publish_draft_v1(s,ins,0,rev2,blank);
   raise exception using errcode='XX000',message='Unvalidated draft published';
  exception when sqlstate 'P0001' then null; end;
  if public.collection_get_draft_v1(s,ins)->'definition'<>d then raise exception 'Failed publication lost draft'; end if;
  if public.collection_publish_draft_v1(s,ins,0,rev2,d)<>1 or jsonb_array_length(public.collection_list_drafts_v1(s))<>0 then raise exception 'Atomic publication failed'; end if;
  if (public.get_my_collection_usage_v1()->>'usedBytes')::bigint-usage0<>1024+octet_length(d::text) then raise exception 'Published draft double charged'; end if;
  rev:=public.collection_save_draft_v1(s,scratch,0,0,blank);
  perform public.collection_discard_draft_v1(s,scratch,rev);
  rev2:=public.collection_save_draft_v1(s,scratch,0,0,blank);
  if rev2=rev then raise exception 'Discarded revision reused'; end if;
  begin
   perform public.collection_discard_draft_v1(s,scratch,rev);
   raise exception using errcode='XX000',message='Stale discard accepted';
  exception when sqlstate 'P0001' then null; end;
  perform public.collection_discard_draft_v1(s,scratch,rev2);
  begin
   perform public.collection_save_draft_v1(encrypted,scratch,0,0,blank);
   raise exception using errcode='XX000',message='Encrypted Study draft accepted';
  exception when insufficient_privilege then null; end;
  u:=public.collection_register_unit_v1(s,'P001','participant');
  o:=public.collection_create_occasion_v1(s,'Baseline'); o2:=public.collection_create_occasion_v1(s,'Follow-up');
  t1:=public.collection_schedule_v1(s,u,o,ins,1); t2:=public.collection_schedule_v1(s,u,o2,ins,1);
  insert into public.study_memberships(study_id,user_id) values(s,c);
  insert into public.study_capabilities(study_id,user_id,capability) values(s,c,'analysis.lock');
  begin
   perform public.collection_grant_task_v1(s,t1,c::text||'@example.invalid');
   raise exception using errcode='XX000',message='Analyst granted task access';
  exception when sqlstate 'P0001' then null; end;
  if public.collection_grant_task_v1(s,t1,b::text||'@example.invalid')<>b then raise exception 'Grant failed'; end if;
  usage1:=(public.get_my_collection_usage_v1()->>'usedBytes')::bigint;
  perform public.collection_grant_task_v1(s,t1,b::text||'@example.invalid');
  if (public.get_my_collection_usage_v1()->>'usedBytes')::bigint<>usage1 then raise exception 'Duplicate grant charged'; end if;
  begin
   perform public.assign_blinded_analyst_by_email(s,b::text||'@example.invalid');
   raise exception using errcode='XX000',message='Analyst replacement silently removed active scope';
  exception when sqlstate 'P0001' then null; end;
  begin
   insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'analysis.lock');
   raise exception using errcode='XX000',message='Direct incompatible analyst grant accepted';
  exception when sqlstate 'P0001' then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  got:=public.collection_my_tasks_v1(s);
  if jsonb_array_length(got)<>1 or got#>>'{0,id}'<>t1::text then raise exception 'Personnel list scope incorrect'; end if;
  if (public.get_my_collection_usage_v1()->>'usedBytes')::bigint<>0 then raise exception 'Personnel charged instead of sponsor'; end if;
  begin
   perform public.collection_get_task_v1(s,t2);
   raise exception using errcode='XX000',message='Unassigned read';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_record_v1(s,t2,0,ans);
   raise exception using errcode='XX000',message='Unassigned write';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_get_task_v1(other,t1);
   raise exception using errcode='XX000',message='Cross-Study read';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_export_v1(s,ins,1);
   raise exception using errcode='XX000',message='Personnel exported Study';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_list_v1(s,'units');
   raise exception using errcode='XX000',message='Personnel read entire unit registry';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_list_drafts_v1(s);
   raise exception using errcode='XX000',message='Personnel read drafts';
  exception when insufficient_privilege then null; end;
  if public.collection_record_v1(s,t1,0,ans)<>1 then raise exception 'Authorized personnel entry failed'; end if;
  if public.collection_record_v1(s,t1,1,corrected,'Synthetic correction')<>2 then raise exception 'Personnel correction failed'; end if;
  got:=public.collection_get_task_v1(s,t1);
  if got->'response' ? 'entry_actor_id' or got->'response' ? 'reason' then raise exception 'Personnel read unnecessary actor/correction metadata'; end if;
  begin
   perform public.collection_get_task_v1(s,t1,1);
   raise exception using errcode='XX000',message='Personnel read historical revision';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  snapshot:=public.collection_export_v1(s,ins,1);
  if jsonb_array_length(snapshot->'rows')<>2 or snapshot#>>'{rows,0,revision}'<>'2' or snapshot#>'{rows,0,answers}'<>corrected or snapshot#>>'{rows,1,revision}'<>'0' or snapshot#>'{rows,1,answers}'<>'null'::jsonb then raise exception 'Snapshot failed to distinguish revisions and missing assessments'; end if;
  if jsonb_array_length(public.collection_export_v1(s,ins,1,o,'P00')->'rows')<>1 or jsonb_array_length(public.collection_export_v1(s,ins,1,o,'Z')->'rows')<>0 then raise exception 'Snapshot filtering incorrect'; end if;
  if public.collection_get_task_v1(s,t1,1)#>'{response,answers}'<>ans then raise exception 'Historical response changed'; end if;
  perform public.collection_revoke_task_v1(s,t1,b);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if jsonb_array_length(public.collection_my_tasks_v1(s))<>0 then raise exception 'Revoked task still listed'; end if;
  begin
   perform public.collection_record_v1(s,t1,2,ans,'Revoked');
   raise exception using errcode='XX000',message='Revoked write accepted';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  perform public.collection_grant_task_v1(s,t1,b::text||'@example.invalid');
  delete from public.study_capabilities where study_id=s and user_id=b and capability='collection.enter';
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'collection.enter');
  execute 'reset role';
  if exists(select 1 from blindstats_collection.task_grants where study_id=s and user_id=b) or (select count(*) from blindstats_collection.task_grant_events where study_id=s and task_id=t1 and user_id=b)<>4 then raise exception 'Capability removal/reactivation did not preserve revocation history'; end if;
  if exists(select 1 from blindstats_randomization.workflows where study_id=s) then raise exception 'Standalone unexpectedly created randomization'; end if;
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V50 STANDALONE COLLECTION SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
