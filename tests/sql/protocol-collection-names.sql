-- Development operator only. All synthetic fixtures roll back on success.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; encrypted uuid; parent uuid; actor uuid; instrument uuid:=gen_random_uuid();
 result jsonb; d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"}]}';
 signature text:='public.protocol_collection_names_v1(uuid)';
 used bigint;
begin
 begin
  if has_function_privilege('anon',signature,'EXECUTE') or has_function_privilege('service_role',signature,'EXECUTE') or not has_function_privilege('authenticated',signature,'EXECUTE') then raise exception 'Invalid name lookup RPC grants'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) x;
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Units '||a); select id into s from public.studies where name='[INTEGRATION TEST] Units '||a;
  insert into public.studies(name) values('[INTEGRATION TEST] Other units '||a); select id into other from public.studies where name='[INTEGRATION TEST] Other units '||a;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Encrypted units '||a,'recipient_e2ee_v1'); select id into encrypted from public.studies where name='[INTEGRATION TEST] Encrypted units '||a;
  insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'protocol.edit'),(s,c,'analysis.lock');
  if public.protocol_collection_names_v1(s) is distinct from '{"unit":[],"occasion":[],"instrument":[]}'::jsonb then
    raise exception 'Empty lookup changed';
  end if;
  parent:=public.collection_register_unit_v1(s,'PrivateSchoolID','School');
  for i in 1..53 loop
    perform public.collection_register_unit_v1(s,'P'||i,'Student',parent);
  end loop;
  perform public.collection_register_unit_v1(s,'ZLast','Teacher');
  perform public.collection_register_unit_v1(other,'Other','Other type');
  perform public.collection_create_occasion_v1(other,'Other occasion');
  perform public.collection_create_occasion_v1(s,'Baseline');
  perform public.collection_publish_v1(s,instrument,0,d);
  d:=jsonb_set(d,'{title}','"Current title"');
  perform public.collection_publish_v1(s,instrument,1,d);
  perform public.collection_publish_v1(s,gen_random_uuid(),0,d);
  execute 'reset role';
  select charged_bytes into used from blindstats_collection.usage where study_id=s;
  execute 'set local role authenticated';
  result:=public.protocol_collection_names_v1(s);
  if result is distinct from '{"unit":["School","Student","Teacher"],"occasion":["Baseline"],"instrument":["Current title"]}'::jsonb then
    raise exception 'Unexpected names, ordering, duplicate or extra data';
  end if;
  begin
    perform public.protocol_collection_names_v1(encrypted);
    raise exception 'Encrypted Study allowed';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  if (select charged_bytes from blindstats_collection.usage where study_id=s) is distinct from used
     or exists(select 1 from blindstats_protocol.drafts where study_id=s)
     or exists(select 1 from blindstats_protocol.versions where study_id=s)
     or exists(select 1 from blindstats_protocol.events where study_id=s) then
    raise exception 'Name lookup changed usage or Protocol';
  end if;
  foreach actor in array array[b,c,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    begin
      perform public.protocol_collection_names_v1(s);
      raise exception 'Unexpected editor, analyst or outsider access';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  for i in 1..105 loop
    perform public.collection_create_occasion_v1(s,'Follow-up '||i);
  end loop;
  if jsonb_array_length(public.protocol_collection_names_v1(s)->'occasion')<>101 then
    raise exception 'Expected bounded options plus overflow signal';
  end if;
  update public.studies set lifecycle='archived' where id=s;
  begin
    perform public.protocol_collection_names_v1(s);
    raise exception 'Archived Study allowed';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then raise notice 'V59 COLLECTION NAMES SQL VALIDATION PASSED'; end;
end; $test$;
