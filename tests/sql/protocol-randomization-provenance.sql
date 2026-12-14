-- Development operator only. Deliberate BS998 rolls back all fixtures.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; stale uuid; w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); w3 uuid:=gen_random_uuid();
 d jsonb; p jsonb; p2 jsonb; p3 jsonb; e jsonb; e2 jsonb; e3 jsonb; got jsonb; activation jsonb;
 actual_plan jsonb:='{"engineVersion":"blindstats.randomization.v1","armIds":["Collector","Control"],"method":{"kind":"independent","ratio":[2,1]},"strata":[{"id":"North","capacity":3}]}'::jsonb;
 seq jsonb:='[{"stratumId":"North","armIds":["Collector","Control","Collector"]}]'::jsonb;
 wrapper text:='public.activate_randomization_with_protocol_v1(uuid,uuid,uuid,jsonb,jsonb,text,jsonb,jsonb)';
 blank jsonb:='{"background":{"status":"unspecified","fields":{"rationale":""}},"questions":{"status":"unspecified","fields":{"questions":"","hypotheses":""}},"design":{"status":"unspecified","fields":{"design":""}},"population":{"status":"unspecified","fields":{"population":"","recruitment":"","sample":""}},"team":{"status":"unspecified","fields":{"roles":""}},"assignment":{"status":"unspecified","fields":{"plan":""}},"collection":{"status":"unspecified","fields":{"outcomes":"","instruments":"","occasions":""}},"blinding":{"status":"unspecified","fields":{"strategy":""}},"analysis":{"status":"unspecified","fields":{"approach":"","decisions":""}},"ethics":{"status":"unspecified","fields":{"governance":""}},"reporting":{"status":"unspecified","fields":{"reporting":""}}}'::jsonb;
 plan_id text:='11111111-1111-4111-8111-111111111111'; control_id text:='22222222-2222-4222-8222-222222222222'; member_id text:='33333333-3333-4333-8333-333333333333'; stratum_id text:='44444444-4444-4444-8444-444444444444'; unrelated_id text:='55555555-5555-4555-8555-555555555555';
begin
 if has_function_privilege('authenticated',wrapper,'EXECUTE') or has_function_privilege('anon',wrapper,'EXECUTE') or not has_function_privilege('service_role',wrapper,'EXECUTE')
 or has_table_privilege('authenticated','blindstats_randomization.protocol_provenance','SELECT') or has_table_privilege('service_role','blindstats_randomization.protocol_provenance','INSERT')
 or has_function_privilege('anon','public.get_randomization_protocol_provenance_v1(uuid)','EXECUTE')
 or has_function_privilege('service_role','public.get_randomization_protocol_source_v1(uuid,jsonb)','EXECUTE') then raise exception 'Provenance grants too broad'; end if;
 if (select provolatile from pg_proc where oid='blindstats_protocol.randomization_projection_v1(jsonb)'::regprocedure)<>'s' then raise exception 'Projection volatility not corrected'; end if;
 insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) x;
 perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 insert into public.studies(name) values('[INTEGRATION TEST] Provenance draft '||a); select id into s from public.studies where name='[INTEGRATION TEST] Provenance draft '||a;
 insert into public.studies(name) values('[INTEGRATION TEST] Provenance committed '||a); select id into other from public.studies where name='[INTEGRATION TEST] Provenance committed '||a;
 insert into public.studies(name) values('[INTEGRATION TEST] Provenance stale '||a); select id into stale from public.studies where name='[INTEGRATION TEST] Provenance stale '||a;
 insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
 insert into public.study_capabilities(study_id,user_id,capability) values(s,a,'randomization.configure'),(s,b,'randomization.configure'),(other,a,'randomization.configure'),(stale,a,'randomization.configure') on conflict do nothing;
 perform public.protocol_set_access_v1(s,c,'reader');
 select jsonb_object_agg(x.key,x.value||'{"notes":"","records":[],"extras":[]}'::jsonb) into d from jsonb_each(blank) x;
 d:=jsonb_set(jsonb_set(d,'{design,status}','"specified"'),'{design,records}',jsonb_build_array(jsonb_build_object('id',control_id,'kind','condition','name','Control','notes','SECRET_NOTE','values','{"description":"SECRET_DESCRIPTION"}'::jsonb,'extras','[]'::jsonb)));
 d:=jsonb_set(jsonb_set(d,'{team,status}','"specified"'),'{team,records}',jsonb_build_array(jsonb_build_object('id',member_id,'kind','member','name','Collector','notes','SECRET_MEMBER_NOTE','values',jsonb_build_object('contact','SECRET_CONTACT','account',a::text),'extras','[]'::jsonb)));
 d:=jsonb_set(jsonb_set(d,'{assignment,status}','"specified"'),'{assignment,records}',jsonb_build_array(
   jsonb_build_object('id',plan_id,'kind','assignment','name','SECRET_PLAN_NAME','notes','SECRET_PLAN_NOTE','values',jsonb_build_object('destinations',jsonb_build_array(member_id,control_id),'method',jsonb_build_array('independent'),'ratio','Collector=2; Control=1','purpose','SECRET_PURPOSE'),'extras','[]'::jsonb),
   jsonb_build_object('id',stratum_id,'kind','stratum','name','North','notes','SECRET_STRATUM_NOTE','values',jsonb_build_object('plans',jsonb_build_array(plan_id),'capacity',12,'criteria','SECRET_CRITERIA','allocation','Collector=8; Control=4'),'extras','[]'::jsonb),
   jsonb_build_object('id',unrelated_id,'kind','stratum','name','SECRET_UNLINKED','notes','','values','{"capacity":5}'::jsonb,'extras','[]'::jsonb)));
 perform public.protocol_save_v2(s,0,d);
 perform public.protocol_save_v2(other,0,d);
 perform public.protocol_save_v2(stale,0,d);
 p:=public.protocol_randomization_defaults_v1(s);
 p3:=public.protocol_randomization_defaults_v1(stale);
 if p is null or p3 is null or public.get_randomization_protocol_source_v1(s,p->'source') is distinct from p then raise exception 'Original draft not retrieved'; end if;
 if public.get_randomization_protocol_provenance_v1(s) is not null then raise exception 'Read created provenance'; end if;
 perform public.protocol_commit_v1(other,1,'');
 p2:=public.protocol_randomization_defaults_v1(other);
 if p2->'source' is distinct from '{"kind":"committed","version":1}'::jsonb then raise exception 'Expected committed source'; end if;
 d:=jsonb_set(d,'{assignment,records,1,values,capacity}','15');
 perform public.protocol_save_v2(other,2,d);
 perform public.protocol_save_v2(stale,1,d);
 if public.get_randomization_protocol_source_v1(other,p2->'source') is distinct from p2 then raise exception 'Immutable historical source lost'; end if;
 if public.get_randomization_protocol_source_v1(stale,p3->'source') is not null then raise exception 'Stale draft accepted'; end if;
 e:=jsonb_build_object('source',p->'source','assignmentId',plan_id,'mappingVersion','blindstats.protocol.randomization.v1','mapped','{"method":"independent","armIds":["Collector","Control"],"ratio":[2,1],"strata":[{"id":"North","capacity":12}]}'::jsonb);
 e2:=jsonb_set(e,'{source}',p2->'source'); e3:=jsonb_set(e,'{source}',p3->'source');
 execute 'reset role';
 -- Verify that denied configurators cannot attach otherwise valid evidence.
 -- Deliberate subtransaction rollback keeps the fixture eligible for the real test.
 begin
  perform public.activate_randomization_with_protocol_v1(s,b,w,actual_plan,seq,repeat('f',64),p,e);
  if exists(select 1 from blindstats_randomization.protocol_provenance where workflow_id=w) then raise exception 'Configurator without Protocol access attached evidence'; end if;
  raise exception using errcode='BS997',message='Independent activation verified';
 exception when sqlstate 'BS997' then null; end;
 -- A projection mismatch with otherwise current identity must also fall back.
 begin
  perform public.activate_randomization_with_protocol_v1(s,a,w,actual_plan,seq,repeat('f',64),jsonb_set(p,'{assignment,ratio}','"1:1"'),e);
  if exists(select 1 from blindstats_randomization.protocol_provenance where workflow_id=w) then raise exception 'Changed projection attached'; end if;
  raise exception using errcode='BS997',message='Independent activation verified';
 exception when sqlstate 'BS997' then null; end;
 -- Force a failure at the final insert, AFTER the legacy activation returns.
 -- A subtransaction must undo the workflow and positions as well as the row.
 begin
  alter table blindstats_randomization.protocol_provenance add constraint v55_test_forced_failure check(false) not valid;
  perform public.activate_randomization_with_protocol_v1(s,a,w,actual_plan,seq,repeat('a',64),p,e);
  raise exception using errcode='XX000',message='Forced provenance failure did not occur';
 exception when check_violation then
  if sqlerrm not like '%v55_test_forced_failure%' then raise; end if;
 end;
 if exists(select 1 from blindstats_randomization.workflows where id=w) or exists(select 1 from blindstats_randomization.positions where workflow_id=w) or exists(select 1 from blindstats_randomization.protocol_provenance where workflow_id=w) then raise exception 'Atomic rollback failed'; end if;
 activation:=public.activate_randomization_with_protocol_v1(s,a,w,actual_plan,seq,repeat('a',64),p,e);
 if (select evidence from blindstats_randomization.protocol_provenance where workflow_id=w) is distinct from e then raise exception 'Draft evidence missing'; end if;
 if (select plan from blindstats_randomization.workflows where id=w) is distinct from actual_plan then raise exception 'Actual edited plan changed'; end if;
 if public.activate_randomization_with_protocol_v1(s,a,w,actual_plan,seq,repeat('b',64),p,e2) is distinct from activation then raise exception 'Retry not idempotent'; end if;
 if (select evidence from blindstats_randomization.protocol_provenance where workflow_id=w) is distinct from e then raise exception 'Retry rewrote evidence'; end if;
 begin
  update blindstats_randomization.protocol_provenance set evidence=e2 where workflow_id=w;
  raise exception using errcode='XX000',message='Evidence mutable';
 exception when sqlstate 'P0001' then null; end;
 begin
  delete from blindstats_randomization.protocol_provenance where workflow_id=w;
  raise exception using errcode='XX000',message='Evidence deletable';
 exception when sqlstate 'P0001' then null; end;
 perform public.activate_randomization_with_protocol_v1(other,a,w2,actual_plan,seq,repeat('c',64),p2,e2);
 if (select evidence from blindstats_randomization.protocol_provenance where workflow_id=w2) is distinct from e2 then raise exception 'Historical committed evidence missing'; end if;
 -- Simulated amendment between server read and transactional verification.
 activation:=public.activate_randomization_with_protocol_v1(stale,a,w3,actual_plan,seq,repeat('d',64),p3,e3);
 if exists(select 1 from blindstats_randomization.protocol_provenance where workflow_id=w3) then raise exception 'Stale evidence attached'; end if;
 if public.activate_randomization_with_protocol_v1(stale,a,w3,actual_plan,seq,repeat('e',64),p3,e3) is distinct from activation or exists(select 1 from blindstats_randomization.protocol_provenance where workflow_id=w3) then raise exception 'Retry backfilled evidence'; end if;
 execute 'set local role authenticated';
 if public.get_randomization_protocol_provenance_v1(s) is distinct from e or public.get_randomization_protocol_provenance_v1(other) is distinct from e2 then raise exception 'Authorized read incorrect'; end if;
 if public.get_randomization_protocol_provenance_v1(stale) is not null then raise exception 'Independent activation has provenance'; end if;
 got:=public.get_randomization_workflow_v1(s);
 if got ? 'provenance' or got ? 'evidence' or got::text like '%blindstats.protocol.randomization.v1%' then raise exception 'Ordinary workflow exposes provenance'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.get_randomization_protocol_provenance_v1(s) is not null then raise exception 'Configurator alone saw evidence'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 perform public.protocol_set_access_v1(s,b,'reader');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.get_randomization_protocol_provenance_v1(s) is distinct from e or public.get_randomization_protocol_provenance_v1(other) is not null then raise exception 'Intersection/cross-Study read incorrect'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'analysis.lock');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.get_randomization_protocol_provenance_v1(s) is not null then raise exception 'Isolated analyst saw evidence'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.get_randomization_protocol_provenance_v1(s) is not null then raise exception 'Protocol reader alone saw evidence'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',outsider::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.get_randomization_protocol_provenance_v1(s) is not null then raise exception 'Outsider saw evidence'; end if;
 execute 'reset role';
 raise exception using errcode='BS998',message='V55 PROTOCOL RANDOMIZATION PROVENANCE SQL VALIDATION PASSED (fixtures rolled back)';
end; $test$;
