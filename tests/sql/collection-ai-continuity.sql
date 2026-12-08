-- Development operator only. Synthetic fixtures and configuration changes roll back.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s uuid; other uuid; encrypted uuid;
 ins uuid:=gen_random_uuid(); u uuid; o uuid; task uuid; r1 uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid();
 ordinary bigint; before_usage bigint; delta bigint; total bigint; fixture_plan text:='continuity_fixture_'||replace(gen_random_uuid()::text,'-','');
 d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"}]}';
 ans jsonb:='{"score":{"state":"observed","value":0}}';
 corrected jsonb:='{"score":{"state":"observed","value":1}}';
begin
 begin
  if has_schema_privilege('authenticated','blindstats_ai','USAGE') or has_table_privilege('service_role','blindstats_ai.requests','SELECT') or has_function_privilege('authenticated','public.collection_ai_reserve_v1(uuid,uuid,uuid)','EXECUTE') or has_function_privilege('anon','public.collection_ai_settle_v1(uuid,integer,integer)','EXECUTE') or not has_function_privilege('service_role','public.collection_ai_reserve_v1(uuid,uuid,uuid)','EXECUTE') then raise exception 'AI ledger privileges incorrect'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{}'),(b,b::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Continuity '||a::text); select id into s from public.studies where name='[INTEGRATION TEST] Continuity '||a::text;
  insert into public.studies(name) values('[INTEGRATION TEST] Continuity other '||a::text); select id into other from public.studies where name='[INTEGRATION TEST] Continuity other '||a::text;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] AI encrypted '||a::text,'recipient_e2ee_v1'); select id into encrypted from public.studies where name='[INTEGRATION TEST] AI encrypted '||a::text;
  perform public.collection_publish_v1(s,ins,0,d);
  u:=public.collection_register_unit_v1(s,'P1','participant'); o:=public.collection_create_occasion_v1(s,'Baseline'); task:=public.collection_schedule_v1(s,u,o,ins,1);
  ordinary:=(public.get_my_collection_usage_v1()->>'usedBytes')::bigint;
  execute 'reset role';
  -- Simulate downgrade or capacity exhaustion without changing a shared plan.
  insert into blindstats_membership.plans values(fixture_plan,'Synthetic fixture',3,104857600,1000);
  insert into blindstats_collection.limits values(fixture_plan,ordinary);
  update blindstats_membership.accounts set plan_code=fixture_plan,entitled_until=clock_timestamp()+interval '1 day' where user_id=a;
  execute 'set local role authenticated';
  begin
   perform public.collection_create_occasion_v1(other,'Not allowed'); raise exception using errcode='XX000',message='Reserve spent on new occasion';
  exception when sqlstate 'BS001' then null; end;
  if public.collection_record_v1(s,task,0,ans)<>1 then raise exception 'Existing assessment could not be completed'; end if;
  delta:=1024+octet_length(jsonb_build_array(ans,null)::text);
  if (public.get_my_collection_usage_v1()->>'continuityUsedBytes')::bigint<>delta or (public.get_my_collection_usage_v1()->>'usedBytes')::bigint<>ordinary+delta then raise exception 'Continuity accounting failed'; end if;
  if public.collection_record_v1(s,task,0,ans)<>1 or (public.get_my_collection_usage_v1()->>'continuityUsedBytes')::bigint<>delta then raise exception 'Exact retry charged again'; end if;
  if public.collection_record_v1(s,task,1,corrected,'Synthetic correction')<>2 then raise exception 'Correction denied'; end if;
  before_usage:=(public.get_my_collection_usage_v1()->>'usedBytes')::bigint;
  execute 'reset role';
  update blindstats_collection.continuity_usage set used_bytes=10485760 where sponsor_id=a;
  execute 'set local role authenticated';
  begin
   perform public.collection_record_v1(s,task,2,ans,'Another correction'); raise exception using errcode='XX000',message='Continuity reserve exceeded';
  exception when sqlstate 'BS001' then null; end;
  if (public.get_my_collection_usage_v1()->>'usedBytes')::bigint<>before_usage or public.collection_get_task_v1(s,task)->>'latest_revision'<>'2' then raise exception 'Exhausted reserve lost or changed existing research'; end if;
  execute 'reset role';
  -- Authorize synthetic Pro for the AI-only ledger test.
  update blindstats_membership.accounts set plan_code='pro',entitled_until=clock_timestamp()+interval '1 day' where user_id=a;
  update blindstats_membership.accounts set plan_code='free',entitled_until=null where user_id=b;
  -- The settings row serializes budget tests against actual calls; test before enabling AI.
  if exists(select 1 from blindstats_ai.settings where enabled) then raise exception 'Disable Development AI before rollback-only ledger test'; end if;
  execute 'set local role service_role';
  begin
   perform public.collection_ai_reserve_v1(a,s,r1); raise exception using errcode='XX000',message='Disabled AI dispatched';
  exception when sqlstate 'BS003' then null; end;
  execute 'reset role';
  update blindstats_ai.settings set enabled=true,account_limit=1000000,platform_limit=10000000 where singleton;
  -- Existing usage from earlier test runs may be present; do not erase it.
  select coalesce(sum(coalesce(charged_micros,reserved_micros)),0) into total from blindstats_ai.requests where period=date_trunc('month',clock_timestamp() at time zone 'UTC')::date or settled_at is null;
  if total>9000000 then raise exception 'Insufficient Development budget headroom for fixture'; end if;
  execute 'set local role service_role';
  begin
   perform public.collection_ai_reserve_v1(b,s,r1); raise exception using errcode='XX000',message='Nonmember admitted';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_ai_reserve_v1(a,encrypted,r1); raise exception using errcode='XX000',message='Encrypted Study admitted';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  update blindstats_membership.accounts set plan_code='free',entitled_until=null where user_id=a;
  execute 'set local role service_role';
  begin
   perform public.collection_ai_reserve_v1(a,s,r1); raise exception using errcode='XX000',message='Free actor admitted';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  update blindstats_membership.accounts set plan_code='pro',entitled_until=clock_timestamp()+interval '1 day' where user_id=a;
  execute 'set local role service_role';
  if not public.collection_ai_reserve_v1(a,s,r1) or not public.collection_ai_reserve_v1(a,other,r2) then raise exception 'Expected reservation'; end if;
  begin
   perform public.collection_ai_reserve_v1(a,s,r3); raise exception using errcode='XX000',message='Account cap bypass';
  exception when sqlstate 'BS004' then null; end;
  if not public.collection_ai_settle_v1(r1,100,20) or not public.collection_ai_settle_v1(r1,100,20) then raise exception 'Settlement failed'; end if;
  begin
   perform public.collection_ai_settle_v1(r1,1,0); raise exception using errcode='XX000',message='Changed settlement accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_ai_settle_v1(r2,100,4097); raise exception using errcode='XX000',message='Invalid usage accepted';
  exception when sqlstate 'P0001' then null; end;
  execute 'reset role';
  if (select charged_micros from blindstats_ai.requests where id=r1)<>50 or (select settled_at from blindstats_ai.requests where id=r2) is not null then raise exception 'Incorrect reconciliation'; end if;
  update blindstats_ai.requests set period=(period-interval '1 month')::date where id=r2;
  update blindstats_ai.settings set platform_limit=total+700049 where singleton;
  execute 'set local role service_role';
  begin
   perform public.collection_ai_reserve_v1(a,s,r3); raise exception using errcode='XX000',message='Platform cap or prior-period hold bypassed';
  exception when sqlstate 'BS004' then null; end;
  execute 'reset role';
  update blindstats_ai.settings set platform_limit=10000000 where singleton;
  execute 'set local role service_role';
  if not public.collection_ai_reserve_v1(a,s,r3) then raise exception 'Reconciled capacity not available'; end if;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V50 COLLECTION AI AND CONTINUITY SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
