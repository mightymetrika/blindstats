-- Development only. Uses synthetic accounts and rolls back the entire transaction.
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); s uuid; c jsonb; design_id text:=gen_random_uuid()::text; unit_id text:=gen_random_uuid()::text; analysis_id text:=gen_random_uuid()::text; saved jsonb; roster jsonb; public_handle text:='audit'||left(replace(a::text,'-',''),20); private_handle text:='audit'||left(replace(b::text,'-',''),20);
begin
 if has_function_privilege('anon','public.protocol_authoring_members_v1(uuid)','EXECUTE') or has_function_privilege('service_role','public.protocol_authoring_members_v1(uuid)','EXECUTE') or not has_function_privilege('authenticated','public.protocol_authoring_members_v1(uuid)','EXECUTE') then raise exception 'Invalid authoring roster grants'; end if;
 insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,outsider]) x;
 insert into blindstats_portfolio.research_profiles(user_id,username,public_name,is_public) values(a,public_handle,'Synthetic public account',true),(b,private_handle,'Synthetic private account',false) on conflict(user_id) do update set username=excluded.username,public_name=excluded.public_name,is_public=excluded.is_public;
 perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 insert into public.studies(name) values('[INTEGRATION TEST] Protocol authoring '||a); select id into s from public.studies where name='[INTEGRATION TEST] Protocol authoring '||a;
 insert into public.study_memberships(study_id,user_id) values(s,b);
 roster:=public.protocol_authoring_members_v1(s);
 if jsonb_array_length(roster)<>2 or not exists(select 1 from jsonb_array_elements(roster) r where r->>'id'=a::text and r->>'label'='@'||public_handle) or not exists(select 1 from jsonb_array_elements(roster) r where r->>'id'=b::text and r->>'label'=b::text||'@example.invalid') or roster::text like '%'||private_handle||'%' or roster::text like '%'||outsider::text||'%' then raise exception 'Admin authoring roster mismatch'; end if;
 c:='{"background":{"status":"unspecified","fields":{"rationale":""}},"questions":{"status":"unspecified","fields":{"questions":"","hypotheses":""}},"design":{"status":"unspecified","fields":{"design":""}},"population":{"status":"unspecified","fields":{"population":"","recruitment":"","sample":""}},"team":{"status":"unspecified","fields":{"roles":""}},"assignment":{"status":"unspecified","fields":{"plan":""}},"collection":{"status":"unspecified","fields":{"outcomes":"","instruments":"","occasions":""}},"blinding":{"status":"unspecified","fields":{"strategy":""}},"analysis":{"status":"unspecified","fields":{"approach":"","decisions":""}},"ethics":{"status":"unspecified","fields":{"governance":""}},"reporting":{"status":"unspecified","fields":{"reporting":""}}}'::jsonb;
 select jsonb_object_agg(x.key,x.value||'{"notes":"","records":[],"extras":[]}'::jsonb) into c from jsonb_each(c) x;
 c:=jsonb_set(jsonb_set(c,'{design,status}','"specified"'),'{design,records}',jsonb_build_array(jsonb_build_object('id',design_id,'kind','design','name','Single-group component','notes','','values',jsonb_build_object('units',jsonb_build_array(unit_id)),'extras','[]'::jsonb),jsonb_build_object('id',unit_id,'kind','unit','name','Participant','notes','','values','{}'::jsonb,'extras','[]'::jsonb)));
 if public.protocol_save_v2(s,0,c)<>1 then raise exception 'First section save failed'; end if;
 if public.protocol_commit_v1(s,1,'')<>1 then raise exception 'Initial commitment failed'; end if;
 saved:=c;
 c:=jsonb_set(jsonb_set(c,'{analysis,status}','"specified"'),'{analysis,records}',jsonb_build_array(jsonb_build_object('id',analysis_id,'kind','analysis','name','Reliable change','notes','','values',jsonb_build_object('designs',jsonb_build_array(design_id)),'extras','[]'::jsonb)));
 begin perform public.protocol_save_v2(s,2,jsonb_set(c,'{analysis,records,0,values,designs}',jsonb_build_array(unit_id))); raise exception 'Wrong-kind design reference accepted'; exception when invalid_parameter_value then null; end;
 if public.protocol_save_v2(s,2,c)<>3 then raise exception 'Second section save failed'; end if;
 begin perform public.protocol_save_v2(s,2,c); raise exception 'Stale section save accepted'; exception when serialization_failure then null; end;
 if public.protocol_get_v1(s)->'versions'->0->'content' is distinct from saved then raise exception 'Committed snapshot changed'; end if;
 perform public.protocol_set_access_v1(s,b,'reader');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 begin perform public.protocol_authoring_members_v1(s); raise exception 'Reader received editor roster'; exception when insufficient_privilege then null; end;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
 perform public.protocol_set_access_v1(s,b,'editor');
 execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
 roster:=public.protocol_authoring_members_v1(s);
 if jsonb_array_length(roster)<>2 or not exists(select 1 from jsonb_array_elements(roster) r where r->>'id'=a::text and r->>'label'='@'||public_handle) or roster::text like '%@example.invalid%' or roster::text like '%'||private_handle||'%' then raise exception 'Editor roster disclosed private identity'; end if;
 execute 'reset role'; perform set_config('request.jwt.claim.sub',outsider::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true); execute 'set local role authenticated';
 begin perform public.protocol_authoring_members_v1(s); raise exception 'Nonmember received roster'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 raise exception using errcode='BS998',message='V53 PROTOCOL AUTHORING SQL VALIDATION PASSED (fixtures rolled back)';
end; $test$;
