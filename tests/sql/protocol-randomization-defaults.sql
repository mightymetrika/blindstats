-- Development operator only. Deliberate BS998 rolls back all synthetic fixtures.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; workflow uuid:=gen_random_uuid(); result jsonb; d jsonb; original jsonb;
 blank jsonb:='{"background":{"status":"unspecified","fields":{"rationale":""}},"questions":{"status":"unspecified","fields":{"questions":"","hypotheses":""}},"design":{"status":"unspecified","fields":{"design":""}},"population":{"status":"unspecified","fields":{"population":"","recruitment":"","sample":""}},"team":{"status":"unspecified","fields":{"roles":""}},"assignment":{"status":"unspecified","fields":{"plan":""}},"collection":{"status":"unspecified","fields":{"outcomes":"","instruments":"","occasions":""}},"blinding":{"status":"unspecified","fields":{"strategy":""}},"analysis":{"status":"unspecified","fields":{"approach":"","decisions":""}},"ethics":{"status":"unspecified","fields":{"governance":""}},"reporting":{"status":"unspecified","fields":{"reporting":""}}}'::jsonb;
 plan_id text:='11111111-1111-4111-8111-111111111111'; control_id text:='22222222-2222-4222-8222-222222222222'; member_id text:='33333333-3333-4333-8333-333333333333'; stratum_id text:='44444444-4444-4444-8444-444444444444'; unrelated_id text:='55555555-5555-4555-8555-555555555555';
 rpc text:='public.protocol_randomization_defaults_v1(uuid)';
begin
 if has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE') or not has_function_privilege('authenticated',rpc,'EXECUTE') or has_function_privilege('authenticated','blindstats_protocol.randomization_projection_v1(jsonb)','EXECUTE') then raise exception 'Invalid projection grants'; end if;
 insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) x;
 perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 insert into public.studies(name) values('[INTEGRATION TEST] Protocol defaults '||a); select id into s from public.studies where name='[INTEGRATION TEST] Protocol defaults '||a;
 insert into public.studies(name) values('[INTEGRATION TEST] Other defaults '||a); select id into other from public.studies where name='[INTEGRATION TEST] Other defaults '||a;
 insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
 insert into public.study_capabilities(study_id,user_id,capability) values(s,a,'randomization.configure'),(s,b,'randomization.configure'),(other,a,'randomization.configure') on conflict do nothing;
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'No Protocol returned source'; end if;
 select jsonb_object_agg(x.key,x.value||'{"notes":"","records":[],"extras":[]}'::jsonb) into d from jsonb_each(blank) x;
 d:=jsonb_set(jsonb_set(d,'{design,status}','"specified"'),'{design,records}',jsonb_build_array(jsonb_build_object('id',control_id,'kind','condition','name','Control','notes','SECRET_NOTE','values','{"description":"SECRET_DESCRIPTION"}'::jsonb,'extras','[]'::jsonb)));
 d:=jsonb_set(jsonb_set(d,'{team,status}','"specified"'),'{team,records}',jsonb_build_array(jsonb_build_object('id',member_id,'kind','member','name','Collector','notes','SECRET_MEMBER_NOTE','values',jsonb_build_object('contact','SECRET_CONTACT','account',a::text),'extras','[]'::jsonb)));
 d:=jsonb_set(jsonb_set(d,'{assignment,status}','"specified"'),'{assignment,records}',jsonb_build_array(
   jsonb_build_object('id',plan_id,'kind','assignment','name','SECRET_PLAN_NAME','notes','SECRET_PLAN_NOTE','values',jsonb_build_object('destinations',jsonb_build_array(member_id,control_id),'method',jsonb_build_array('independent'),'ratio','Collector=2; Control=1','purpose','SECRET_PURPOSE'),'extras','[]'::jsonb),
   jsonb_build_object('id',stratum_id,'kind','stratum','name','North','notes','SECRET_STRATUM_NOTE','values',jsonb_build_object('plans',jsonb_build_array(plan_id),'capacity',12,'criteria','SECRET_CRITERIA','allocation','Collector=8; Control=4'),'extras','[]'::jsonb),
   jsonb_build_object('id',unrelated_id,'kind','stratum','name','SECRET_UNLINKED','notes','','values','{"capacity":5}'::jsonb,'extras','[]'::jsonb)));
 original:=d;
 if public.protocol_save_v2(s,0,d)<>1 then raise exception 'Draft save failed'; end if;
 result:=public.protocol_randomization_defaults_v1(s);
 if result->'source' is distinct from '{"kind":"draft","revision":1,"baseVersion":0}'::jsonb then raise exception 'Draft identity wrong'; end if;
 if result->'assignment' is distinct from jsonb_build_object('id',plan_id,'method',jsonb_build_array('independent'),'ratio','Collector=2; Control=1','hasOtherDestinations',false,'destinations',jsonb_build_array(jsonb_build_object('id',member_id,'kind','member','name','Collector'),jsonb_build_object('id',control_id,'kind','condition','name','Control')),'strata',jsonb_build_array(jsonb_build_object('id',stratum_id,'name','North','capacity',12,'allocation','Collector=8; Control=4'))) then raise exception 'Projection not exactly allowlisted'; end if;
 if result::text like '%SECRET_%' or result::text like '%'||a::text||'%' then raise exception 'Private fields surfaced'; end if;
 if public.protocol_commit_v1(s,1,'')<>1 then raise exception 'Commit fixture failed'; end if;
 if public.protocol_randomization_defaults_v1(s)->'source' is distinct from '{"kind":"committed","version":1}'::jsonb then raise exception 'Committed source wrong'; end if;
 d:=jsonb_set(d,'{assignment,records,1,values,capacity}','15');
 if public.protocol_save_v2(s,2,d)<>3 then raise exception 'Amendment save failed'; end if;
 if public.protocol_randomization_defaults_v1(s)->'source' is distinct from '{"kind":"draft","revision":3,"baseVersion":1}'::jsonb then raise exception 'Amended draft mistaken for commitment'; end if;
 -- Only one operation can be chosen; no fallback to old committed content.
 d:=jsonb_set(d,'{assignment,records}',(d->'assignment'->'records')||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'kind','assignment','name','Other operation','notes','','values','{}'::jsonb,'extras','[]'::jsonb)));
 if public.protocol_save_v2(s,3,d)<>4 then raise exception 'Multiple operation fixture save failed'; end if;
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'Multiple operations selected'; end if;
 if public.protocol_save_v2(s,4,original)<>5 then raise exception 'Restore fixture failed'; end if;
 if public.protocol_randomization_defaults_v1(s)->'source' is distinct from '{"kind":"committed","version":1}'::jsonb then raise exception 'Identical draft not recognized'; end if;
 perform public.protocol_set_access_v1(s,c,'reader');
 -- Configurator alone and Protocol reader alone both denied.
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'Configurator without protocol saw source'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'Protocol reader without configuration saw source'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 perform public.protocol_set_access_v1(s,b,'reader');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.protocol_randomization_defaults_v1(s) is null or public.protocol_randomization_defaults_v1(other) is not null then raise exception 'Intersection or cross-Study isolation wrong'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'analysis.lock');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'Retained analyst grants exposed source'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',outsider::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true); execute 'set local role authenticated';
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'Outsider saw source'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 -- Archived source is suppressed even though ordinary Protocol reads remain available.
 if public.protocol_save_v2(other,0,original)<>1 then raise exception 'Second fixture save failed'; end if;
 update public.studies set lifecycle='archived' where id=other;
 if public.protocol_randomization_defaults_v1(other) is not null then raise exception 'Archived Study source exposed'; end if;
 execute 'reset role';
 if exists(select 1 from blindstats_randomization.workflows where study_id in (s,other)) or (select revision from blindstats_protocol.drafts where study_id=s)<>5 then raise exception 'Initialization persisted operational configuration or altered source'; end if;
 perform public.activate_randomization_v1(s,a,workflow,
   '{"engineVersion":"blindstats.randomization.v1","armIds":["Control","Collector"],"method":{"kind":"complete"},"strata":[{"id":"North","capacity":2,"fixedCounts":[1,1]}]}'::jsonb,
   '[{"stratumId":"North","armIds":["Control","Collector"]}]'::jsonb,repeat('a',64));
 execute 'set local role authenticated';
 if public.protocol_randomization_defaults_v1(s) is not null then raise exception 'Activated workflow received defaults'; end if;
 execute 'reset role';
 raise exception using errcode='BS998',message='V55 PROTOCOL RANDOMIZATION DEFAULTS SQL VALIDATION PASSED (fixtures rolled back)';
end; $test$;
