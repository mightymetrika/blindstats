-- Development operator only. Synthetic fixtures always rolled back.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s uuid; other uuid; encrypted uuid;
 fixture_plan text:='fixture_'||replace(a::text,'-','');
 parent uuid; u uuid; foreign_unit uuid; occ uuid; ins uuid:=gen_random_uuid(); task uuid; r jsonb; used bigint;
 d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"},{"id":"choice","label":"Choice","type":"single_choice","options":[{"id":"a","label":"A","code":0},{"id":"b","label":"B","code":1}]}]}';
 answers jsonb:='{"score":{"state":"observed","value":0},"choice":{"state":"missing","reason":"declined"}}';
 corrected jsonb:='{"score":{"state":"observed","value":2},"choice":{"state":"observed","value":"b"}}';
begin
 begin
  if has_schema_privilege('authenticated','blindstats_collection','USAGE') or has_schema_privilege('anon','blindstats_collection','USAGE') or has_schema_privilege('service_role','blindstats_collection','USAGE') or has_function_privilege('anon','public.collection_list_v1(uuid,text,integer)','EXECUTE') or has_function_privilege('service_role','public.collection_record_v1(uuid,uuid,integer,jsonb,text)','EXECUTE') then raise exception 'Collection boundary grants too broad'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{}'),(b,b::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Collection '||a::text);
  select id into s from public.studies where name='[INTEGRATION TEST] Collection '||a::text;
  insert into public.studies(name) values('[INTEGRATION TEST] Other Collection '||a::text);
  select id into other from public.studies where name='[INTEGRATION TEST] Other Collection '||a::text;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Encrypted Collection '||a::text,'recipient_e2ee_v1');
  select id into encrypted from public.studies where name='[INTEGRATION TEST] Encrypted Collection '||a::text;
  insert into public.study_memberships(study_id,user_id) values(s,b);
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'analysis.lock');
  parent:=public.collection_register_unit_v1(s,'school_1','school');
  u:=public.collection_register_unit_v1(s,'student_1','student',parent);
  if public.collection_register_unit_v1(s,'student_1','student',parent)<>u then raise exception 'Unit retry changed ID'; end if;
  foreign_unit:=public.collection_register_unit_v1(other,'school_1','school');
  begin
   perform public.collection_register_unit_v1(s,'cross_study','student',foreign_unit);
   raise exception using errcode='XX000',message='Cross-Study parent accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_register_unit_v1(encrypted,'not_allowed','unit');
   raise exception using errcode='XX000',message='Recipient-only Study accepted hosted collection';
  exception when insufficient_privilege then null; end;
  if public.collection_publish_v1(s,ins,0,d)<>1 then raise exception 'Instrument publication failed'; end if;
  if public.collection_publish_v1(s,ins,0,d)<>1 then raise exception 'Instrument publication retry mismatch'; end if;
  begin
   perform public.collection_publish_v1(s,ins,1,jsonb_set(d,'{items,1,options,0,code}','3'));
   raise exception using errcode='XX000',message='Historical option code changed';
  exception when sqlstate 'P0001' then null; end;
  occ:=public.collection_create_occasion_v1(s,'Baseline');
  task:=public.collection_schedule_v1(s,u,occ,ins,1);
  if public.collection_get_task_v1(s,task)->>'latest_revision'<>'0' then raise exception 'Expected task not distinguishable from response'; end if;
  begin
   perform public.collection_record_v1(s,task,0,'{"score":{"state":"observed","value":2}}');
   raise exception using errcode='XX000',message='Incomplete response accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_record_v1(s,task,0,jsonb_set(answers,'{score,value}','0.5'));
   raise exception using errcode='XX000',message='Fractional integer accepted';
  exception when sqlstate 'P0001' then null; end;
  if public.collection_record_v1(s,task,0,answers)<>1 then raise exception 'Initial response failed'; end if;
  if public.collection_record_v1(s,task,0,answers)<>1 then raise exception 'Response retry duplicated'; end if;
  if public.collection_record_v1(s,task,1,corrected,'Synthetic correction')<>2 then raise exception 'Correction failed'; end if;
  r:=public.collection_get_task_v1(s,task,1);
  if r#>'{response,answers}' is distinct from answers or r->>'latest_revision'<>'2' then raise exception 'Historical response changed'; end if;
  if public.collection_publish_v1(s,ins,1,jsonb_set(d,'{title}','"Revised instrument"'))<>2 then raise exception 'Version 2 publication failed'; end if;
  if public.collection_get_task_v1(s,task)->>'instrument_version'<>'1' then raise exception 'Existing task switched versions'; end if;
  if public.collection_schedule_v1(s,u,public.collection_create_occasion_v1(s,'Follow-up'),ins,2) is null then raise exception 'Longitudinal task failed'; end if;
  execute 'reset role';
  if exists(select 1 from blindstats_randomization.workflows where study_id=s) then raise exception 'Standalone collection required randomization'; end if;
  if (select count(*) from blindstats_collection.responses where study_id=s)<>2 then raise exception 'Response history count wrong'; end if;
  begin
   update blindstats_collection.responses set answers='{}' where study_id=s;
   raise exception using errcode='XX000',message='Mutable response';
  exception when sqlstate 'P0001' then null; end;
  select sum(charged_bytes) into used from blindstats_collection.usage where study_id in (s,other);
  insert into blindstats_membership.plans values(fixture_plan,'Collection fixture',3,4194304,1000);
  insert into blindstats_collection.limits values(fixture_plan,used);
  update blindstats_membership.accounts set plan_code=fixture_plan,entitled_until=clock_timestamp()+interval '1 day' where user_id=a;
  execute 'set local role authenticated';
  begin
   perform public.collection_create_occasion_v1(other,'Quota blocked');
   raise exception using errcode='XX000',message='Sponsor-wide quota bypass';
  exception when sqlstate 'BS001' then null; end;
  if public.collection_get_task_v1(s,task)->>'latest_revision'<>'2' then raise exception 'Existing access lost at quota'; end if;
  -- Existing idempotent registrations do not charge again.
  if public.collection_register_unit_v1(s,'student_1','student',parent)<>u then raise exception 'Retry at quota denied'; end if;
  update public.studies set lifecycle='archived' where id=s;
  begin
   perform public.collection_create_occasion_v1(s,'Archived blocked');
   raise exception using errcode='XX000',message='Archived write accepted';
  exception when sqlstate 'P0001' then null; end;
  if public.collection_get_task_v1(s,task)->>'latest_revision'<>'2' then raise exception 'Archived read lost'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  begin
   perform public.collection_list_v1(s,'tasks');
   raise exception using errcode='XX000',message='Blinded analyst could read collection';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_get_task_v1(s,task);
   raise exception using errcode='XX000',message='Direct task read bypass';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V50 COLLECTION FOUNDATION SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
