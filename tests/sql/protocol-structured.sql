-- Development operator only. Success raises a deliberate error to roll back all fixtures.
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s uuid; old_content jsonb:='{"background":{"status":"unspecified","fields":{"rationale":""}},"questions":{"status":"unspecified","fields":{"questions":"","hypotheses":""}},"design":{"status":"unspecified","fields":{"design":""}},"population":{"status":"unspecified","fields":{"population":"","recruitment":"","sample":""}},"team":{"status":"unspecified","fields":{"roles":""}},"assignment":{"status":"unspecified","fields":{"plan":""}},"collection":{"status":"unspecified","fields":{"outcomes":"","instruments":"","occasions":""}},"blinding":{"status":"unspecified","fields":{"strategy":""}},"analysis":{"status":"unspecified","fields":{"approach":"","decisions":""}},"ethics":{"status":"unspecified","fields":{"governance":""}},"reporting":{"status":"unspecified","fields":{"reporting":""}}}'::jsonb; upgraded jsonb; result jsonb; outcome text:='11111111-1111-4111-8111-111111111111'; analysis_id text:='22222222-2222-4222-8222-222222222222'; member_id text:='33333333-3333-4333-8333-333333333333'; extra_id text:='44444444-4444-4444-8444-444444444444';
begin
 if has_function_privilege('anon','public.protocol_save_v2(uuid,integer,jsonb)','EXECUTE') or has_function_privilege('service_role','public.protocol_save_v2(uuid,integer,jsonb)','EXECUTE') or not has_function_privilege('authenticated','public.protocol_save_v2(uuid,integer,jsonb)','EXECUTE') then raise exception 'Invalid v2 grants'; end if;
 insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b]) x;
 perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 insert into public.studies(name) values('[INTEGRATION TEST] Structured protocol '||a); select id into s from public.studies where name='[INTEGRATION TEST] Structured protocol '||a;
 old_content:=jsonb_set(jsonb_set(old_content,'{design,status}','"specified"'),'{design,fields,design}','"Single-group feasibility"');
 if public.protocol_save_v1(s,0,old_content)<>1 then raise exception 'v1 save fixture failed'; end if;
 if public.protocol_commit_v1(s,1,'')<>1 then raise exception 'v1 commitment fixture failed'; end if;
 select jsonb_object_agg(x.key,x.value||'{"notes":"","records":[],"extras":[]}'::jsonb) into upgraded from jsonb_each(old_content) x;
 upgraded:=jsonb_set(jsonb_set(upgraded,'{collection,status}','"specified"'),'{collection,records}',jsonb_build_array(jsonb_build_object('id',outcome,'kind','outcome','name','Symptoms','notes','','values','{"priority":"Primary"}'::jsonb,'extras','[]'::jsonb)));
 upgraded:=jsonb_set(jsonb_set(upgraded,'{analysis,status}','"specified"'),'{analysis,records}',jsonb_build_array(jsonb_build_object('id',analysis_id,'kind','analysis','name','Primary analysis','notes','','values',jsonb_build_object('outcomes',jsonb_build_array(outcome)),'extras','[]'::jsonb)));
 upgraded:=jsonb_set(jsonb_set(upgraded,'{team,status}','"specified"'),'{team,records}',jsonb_build_array(jsonb_build_object('id',member_id,'kind','member','name','Synthetic analyst','notes','','values',jsonb_build_object('account',a::text),'extras','[]'::jsonb)));
 upgraded:=jsonb_set(upgraded,'{analysis,extras}',jsonb_build_array(jsonb_build_object('id',extra_id,'label','Sensitivity flag','type','boolean','value',false)));
 begin perform public.protocol_save_v2(s,2,jsonb_set(upgraded,'{analysis,records,0,values,outcomes}',jsonb_build_array(member_id))); raise exception 'Wrong-kind reference accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.protocol_save_v2(s,2,jsonb_set(upgraded,'{analysis,extras,0,value}','"false"')); raise exception 'Wrong extra type accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.protocol_save_v2(s,2,jsonb_set(upgraded,'{team,records,0,values,account}',to_jsonb(b::text))); raise exception 'Nonmember account link accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.protocol_save_v2(s,2,jsonb_set(upgraded,'{analysis,status}','"not_applicable"')); raise exception 'Hidden content accepted'; exception when invalid_parameter_value then null; end;
 -- Exercise the public save and commit path without changing revision history on rejection.
 upgraded:=jsonb_set(upgraded,'{design,records}',jsonb_build_array(jsonb_build_object(
   'id',gen_random_uuid(),'kind','phase','name','Observation','notes','','extras','[]'::jsonb,
   'values','{"description":"Review individually","durationMode":"Range","durationUnit":"Weeks","minimum":2,"maximum":6}'::jsonb)));
 for result in select x.v from jsonb_array_elements('[
   {"plannedDefault":7},{"minimum":0},{"maximum":1},{"duration":3},
   {"durationUnit":"Unknown"},{"durationMode":"Fixed"},{"minimum":"2"},{"maximum":null}
 ]'::jsonb) x(v) loop
  begin
   perform public.protocol_save_v2(s,2,jsonb_set(upgraded,'{design,records,0,values}',(upgraded#>'{design,records,0,values}')||result));
   raise exception 'Invalid phase accepted %',result;
  exception when invalid_parameter_value then null; end;
 end loop;
 if public.protocol_save_v2(s,2,upgraded)<>3 then raise exception 'v2 upgrade failed'; end if;
 begin perform public.protocol_save_v2(s,2,upgraded); raise exception 'Stale save accepted'; exception when serialization_failure then null; end;
 begin perform public.protocol_save_v1(s,3,old_content); raise exception 'Downgrade accepted'; exception when invalid_parameter_value then null; end;
 if public.protocol_commit_v1(s,3,'Structured amendment')<>2 then raise exception 'v2 commit failed'; end if;
 result:=public.protocol_get_v1(s);
 if result->'versions'->0->>'schema_version'<>'2' or result->'versions'->1->>'schema_version'<>'1' or result->'versions'->1->'content' is distinct from old_content or result->'versions'->0->'content' is distinct from upgraded then raise exception 'Historical version changed'; end if;
 insert into public.study_memberships(study_id,user_id) values(s,b); perform public.protocol_set_access_v1(s,b,'reader');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 begin perform public.protocol_save_v2(s,4,upgraded); raise exception 'Reader saved v2'; exception when insufficient_privilege then null; end;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 update public.studies set lifecycle='archived' where id=s;
 begin perform public.protocol_save_v2(s,4,upgraded); raise exception 'Archived v2 save accepted'; exception when invalid_parameter_value then null; end;
 execute 'reset role';
 raise exception using errcode='BS998',message='V53 STRUCTURED PROTOCOL SQL VALIDATION PASSED (fixtures rolled back)';
end; $test$;
