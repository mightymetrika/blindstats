-- Development operator only. Synthetic fixtures roll back; no real data.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); d_actor uuid:=gen_random_uuid();
 s uuid; s2 uuid; s3 uuid; w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); w3 uuid:=gen_random_uuid();
 ins uuid:=gen_random_uuid(); ins2 uuid:=gen_random_uuid(); root uuid; child uuid; root2 uuid; person uuid; o uuid; f uuid; o2 uuid;
 t uuid; t_child uuid; t2 uuid; t3 uuid; grant_id uuid:=gen_random_uuid(); event_id uuid:=gen_random_uuid(); rev_id uuid:=gen_random_uuid();
 original_commit uuid; used_commit uuid; cert jsonb; got jsonb; snap jsonb;
 def jsonb:='{"schemaVersion":1,"title":"Synthetic measure","items":[{"id":"score","label":"Score","type":"integer"}]}';
 ans jsonb:='{"score":{"state":"observed","value":1}}'; corrected jsonb:='{"score":{"state":"observed","value":2}}';
 plan jsonb:='{"engineVersion":"blindstats.randomization.v1","armIds":["A","B"],"method":{"kind":"complete"},"strata":[{"id":"North","capacity":2,"fixedCounts":[1,1]},{"id":"South","capacity":2,"fixedCounts":[1,1]}]}';
 seq jsonb:='[{"stratumId":"North","armIds":["A","B"]},{"stratumId":"South","armIds":["B","A"]}]';
 roster jsonb:='[{"unitId":"School1","stratumId":"North"}]';
begin
 begin
  if has_table_privilege('authenticated','blindstats_collection.enrollment_commitments','SELECT') or has_table_privilege('service_role','blindstats_collection.assignment_consumptions','SELECT') or has_function_privilege('anon','public.collection_ready_roster_v1(uuid)','EXECUTE') or has_function_privilege('service_role','public.collection_commit_enrollment_v1(uuid,uuid,integer,integer,boolean,text,text)','EXECUTE') then raise exception 'Integrated private boundary too broad'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{}'),(b,b::text||'@example.invalid','authenticated','authenticated','{}'),(c,c::text||'@example.invalid','authenticated','authenticated','{}'),(d_actor,d_actor::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Linked cluster '||a::text);
  select id into s from public.studies where name='[INTEGRATION TEST] Linked cluster '||a::text;
  insert into public.studies(name) values('[INTEGRATION TEST] Linked individual '||a::text);
  select id into s2 from public.studies where name='[INTEGRATION TEST] Linked individual '||a::text;
  insert into public.studies(name) values('[INTEGRATION TEST] Standalone assignment '||a::text);
  select id into s3 from public.studies where name='[INTEGRATION TEST] Standalone assignment '||a::text;
  perform public.set_randomization_capabilities_v1(s,a::text||'@example.invalid',array['randomization.configure','randomization.release','randomization.assign']);
  perform public.set_randomization_capabilities_v1(s,b::text||'@example.invalid',array['randomization.reveal']);
  perform public.set_randomization_capabilities_v1(s,d_actor::text||'@example.invalid',array['randomization.assign']);
  perform public.set_randomization_capabilities_v1(s2,a::text||'@example.invalid',array['randomization.configure','randomization.assign']);
  perform public.set_randomization_capabilities_v1(s3,a::text||'@example.invalid',array['randomization.configure','randomization.assign']);
  perform public.collection_publish_v1(s,ins,0,def);
  perform public.collection_publish_v1(s2,ins2,0,def);
  root:=public.collection_register_unit_v1(s,'School1','school');
  child:=public.collection_register_unit_v1(s,'Student1','student',root);
  root2:=public.collection_register_unit_v1(s,'School2','school');
  person:=public.collection_register_unit_v1(s2,'P1','participant');
  o:=public.collection_create_occasion_v1(s,'Enrollment'); f:=public.collection_create_occasion_v1(s,'Follow-up'); o2:=public.collection_create_occasion_v1(s2,'Baseline');
  t:=public.collection_schedule_v1(s,root,o,ins,1); t2:=public.collection_schedule_v1(s,root2,o,ins,1); t_child:=public.collection_schedule_v1(s,child,f,ins,1); t3:=public.collection_schedule_v1(s2,person,o2,ins2,1);
  perform public.collection_record_v1(s,t,0,ans); perform public.collection_record_v1(s,t2,0,ans); perform public.collection_record_v1(s2,t3,0,ans);
  perform public.collection_grant_task_v1(s,t_child,c::text||'@example.invalid');
  -- Existing export is unchanged before integration.
  snap:=public.collection_export_v1(s,ins,1);
  if snap ? 'assignment_workflow_id' or (snap#>'{rows,0}') ? 'assignment_unit_research_id' then raise exception 'Standalone collection export changed'; end if;
  execute 'reset role';
  perform public.activate_randomization_v1(s,a,w,plan,seq,repeat('a',64));
  perform public.activate_randomization_v1(s2,a,w2,plan,seq,repeat('b',64));
  perform public.activate_randomization_v1(s3,a,w3,plan,seq,repeat('c',64));
  execute 'set local role authenticated';
  if public.collection_assignment_mode_v1(s) then raise exception 'Plan linked automatically'; end if;
  begin
   perform public.collection_enable_assignment_link_v1(s,t_child);
   raise exception using errcode='XX000',message='Child selected as root assignment unit';
  exception when sqlstate 'P0001' then null; end;
  perform public.collection_enable_assignment_link_v1(s,t);
  if not public.collection_assignment_mode_v1(s) or public.collection_assignment_status_v1(s,t)->>'matchesTask'<>'true' then raise exception 'Opt-in linkage not visible'; end if;
  begin
   perform public.assign_randomization_v1(w,gen_random_uuid(),roster);
   raise exception using errcode='XX000',message='Uncommitted assignment accepted';
  exception when sqlstate 'P0001' then if sqlerrm<>'Linked assignment requires current committed enrollment and matching stratum.' then raise; end if; end;
  original_commit:=public.collection_commit_enrollment_v1(s,t,1,0,true,'North','Synthetic eligible');
  if public.collection_commit_enrollment_v1(s,t,1,0,true,'North','Synthetic eligible')<>original_commit then raise exception 'Commit retry not idempotent'; end if;
  if public.collection_ready_roster_v1(s)<>roster then raise exception 'Ready roster wrong'; end if;
  begin
   perform public.collection_commit_enrollment_v1(s,t,1,0,true,'South','Stale editor');
   raise exception using errcode='XX000',message='Stale decision accepted';
  exception when sqlstate 'P0001' then null; end;
  perform public.collection_record_v1(s,t,1,corrected,'Synthetic pre-assignment correction');
  if public.collection_ready_roster_v1(s)<>'[]'::jsonb then raise exception 'Stale baseline still ready'; end if;
  begin
   perform public.assign_randomization_v1(w,gen_random_uuid(),roster);
   raise exception using errcode='XX000',message='Stale commitment assigned';
  exception when sqlstate 'P0001' then if sqlerrm<>'Linked assignment requires current committed enrollment and matching stratum.' then raise; end if; end;
  perform public.collection_commit_enrollment_v1(s,t,2,1,true,'North','Reassessed eligibility');
  perform public.collection_commit_enrollment_v1(s,t,2,2,false,null,'Withdraw before assignment');
  if public.collection_ready_roster_v1(s)<>'[]'::jsonb then raise exception 'Withdrawn unit still ready'; end if;
  used_commit:=public.collection_commit_enrollment_v1(s,t,2,3,true,'North','Eligible after review');
  begin
   perform public.assign_randomization_v1(w,gen_random_uuid(),'[{"unitId":"School1","stratumId":"South"}]');
   raise exception using errcode='XX000',message='Incorrect stratum assigned';
  exception when sqlstate 'P0001' then if sqlerrm<>'Linked assignment requires current committed enrollment and matching stratum.' then raise; end if; end;
  begin
   perform public.assign_randomization_v1(w,gen_random_uuid(),'[{"unitId":"School1","stratumId":"North"},{"unitId":"School2","stratumId":"North"}]');
   raise exception using errcode='XX000',message='Partial batch with uncommitted unit accepted';
  exception when sqlstate 'P0001' then if sqlerrm<>'Linked assignment requires current committed enrollment and matching stratum.' then raise; end if; end;
  -- Separate assignment operator sees only pseudonymous identifiers and strata.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',d_actor::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',d_actor,'role','authenticated')::text,true); execute 'set local role authenticated';
  if public.collection_ready_roster_v1(s)<>roster then raise exception 'Assigner did not get exact safe roster'; end if;
  begin
   perform public.collection_assignment_status_v1(s,t);
   raise exception using errcode='XX000',message='Assigner obtained enrollment history';
  exception when insufficient_privilege then null; end;
  cert:=public.assign_randomization_v1(w,event_id,roster);
  if cert->'units'<>roster or (cert#>'{units,0}') ? 'armId' then raise exception 'Assignment certificate contains allocation'; end if;
  if public.assign_randomization_v1(w,event_id,roster)<>cert or public.collection_ready_roster_v1(s)<>'[]'::jsonb then raise exception 'Assignment retry or consumption failed'; end if;
  execute 'reset role';
  if not exists(select 1 from blindstats_collection.assignment_consumptions where commitment_id=used_commit and assignment_id=event_id and unit_id='School1') or (select count(*) from blindstats_randomization.units where workflow_id=w)<>1 then raise exception 'Atomic assignment linkage failed'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.collection_record_v1(s,t,2,ans,'Synthetic post-assignment correction');
  got:=public.collection_assignment_status_v1(s,t);
  if got#>>'{history,0,id}'<>used_commit::text or got#>>'{history,0,response_revision}'<>'2' or got#>>'{history,0,assignment_id}'<>event_id::text then raise exception 'Post-assignment correction changed committed inputs'; end if;
  begin
   perform public.collection_commit_enrollment_v1(s,t,3,4,true,'North','Cannot replace assigned decision');
   raise exception using errcode='XX000',message='Assigned enrollment decision replaced';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_grant_task_v1(s,t_child,b::text||'@example.invalid');
   raise exception using errcode='XX000',message='Intervention account granted scoped outcome access';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.set_randomization_capabilities_v1(s,c::text||'@example.invalid',array['randomization.reveal']);
   raise exception using errcode='XX000',message='Scoped collector granted revelation access';
  exception when sqlstate 'P0001' then null; end;
  begin
   insert into public.study_capabilities(study_id,user_id,capability) values(s,c,'study.manage');
   raise exception using errcode='XX000',message='Scoped collector granted another direct capability';
  exception when sqlstate 'P0001' then null; end;
  perform public.authorize_randomization_disclosure_v1(w,grant_id,b,array['School1']);
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  cert:=public.reveal_randomization_v1(w,rev_id,grant_id,array['School1']);
  if cert#>>'{units,0,armId}'<>'A' then raise exception 'Wrong authorized allocation'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin
   perform public.reveal_randomization_v1(w,gen_random_uuid(),grant_id,array['School1']);
   raise exception using errcode='XX000',message='Collector revealed allocation';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_ready_roster_v1(s);
   raise exception using errcode='XX000',message='Collector read enrollment roster';
  exception when insufficient_privilege then null; end;
  got:=public.collection_get_task_v1(s,t_child);
  if got->>'research_id'<>'Student1' or got ? 'allocation' or got ? 'stratum_id' or got ? 'assignment_unit_research_id' then raise exception 'Scoped outcome task leaked assignment metadata'; end if;
  perform public.collection_record_v1(s,t_child,0,ans);
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.set_randomization_capabilities_v1(s,b::text||'@example.invalid',array[]::text[]);
  begin
   perform public.collection_grant_task_v1(s,t_child,b::text||'@example.invalid');
   raise exception using errcode='XX000',message='Prior disclosure ignored after revocation';
  exception when sqlstate 'P0001' then null; end;
  snap:=public.collection_export_v1(s,ins,1,f);
  if snap->>'assignment_workflow_id'<>w::text or snap#>>'{rows,0,research_id}'<>'Student1' or snap#>>'{rows,0,assignment_unit_research_id}'<>'School1' or (snap#>'{rows,0}') ? 'allocation' or (snap#>'{rows,0}') ? 'stratum_id' then raise exception 'Cluster export join key wrong or leaked allocation'; end if;
  got:=public.collection_export_v2(s,ins,1,f,array['Student1','School2']);
  if got->'rows' is distinct from snap->'rows' or got->>'assignment_workflow_id'<>w::text or got->'research_ids' is distinct from '["School2","Student1"]'::jsonb then raise exception 'Exact linked export changed join key or disclosed extra data'; end if;
  perform public.collection_enable_assignment_link_v1(s2,t3);
  perform public.collection_commit_enrollment_v1(s2,t3,1,0,true,'South','Individual eligible');
  perform public.assign_randomization_v1(w2,gen_random_uuid(),'[{"unitId":"P1","stratumId":"South"}]');
  snap:=public.collection_export_v1(s2,ins2,1);
  if snap#>>'{rows,0,assignment_unit_research_id}'<>'P1' then raise exception 'Individual join key wrong'; end if;
  -- Standalone randomization does not require any collection records.
  cert:=public.assign_randomization_v1(w3,gen_random_uuid(),'[{"unitId":"external-id","stratumId":"North"}]');
  if cert#>>'{units,0,unitId}'<>'external-id' or public.collection_assignment_mode_v1(s3) then raise exception 'Standalone randomization broken'; end if;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V50 COLLECTION RANDOMIZATION SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
