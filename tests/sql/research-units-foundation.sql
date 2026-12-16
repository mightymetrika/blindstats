-- Development operator only. All synthetic fixtures roll back on success.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; encrypted uuid; parent uuid; u uuid; foreign_unit uuid; instrument uuid:=gen_random_uuid(); task uuid; occ uuid;
 result jsonb; d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"}]}';
 signature text:='public.research_units_overview_v1(uuid,text,text,integer,uuid,integer)';
 used bigint;
begin
 begin
  if has_function_privilege('anon',signature,'EXECUTE') or has_function_privilege('service_role',signature,'EXECUTE') or not has_function_privilege('authenticated',signature,'EXECUTE') then raise exception 'Invalid research unit RPC grants'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) select x,x::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) x;
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Units '||a); select id into s from public.studies where name='[INTEGRATION TEST] Units '||a;
  insert into public.studies(name) values('[INTEGRATION TEST] Other units '||a); select id into other from public.studies where name='[INTEGRATION TEST] Other units '||a;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Encrypted units '||a,'recipient_e2ee_v1'); select id into encrypted from public.studies where name='[INTEGRATION TEST] Encrypted units '||a;
  insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'collection.enter'),(s,c,'analysis.lock');
  result:=public.research_units_overview_v1(s);
  if result->'totals' is distinct from '{"units":0,"scheduled":0,"recorded":0}'::jsonb or result->'units' is distinct from '[]'::jsonb then raise exception 'Empty registry projection wrong'; end if;
  parent:=public.collection_register_unit_v1(s,'ZZ_SCHOOL','school');
  for i in 1..51 loop perform public.collection_register_unit_v1(s,'P'||lpad(i::text,3,'0'),'participant',parent); end loop;
  u:=public.collection_register_unit_v1(s,'P051','participant',parent);
  foreign_unit:=public.collection_register_unit_v1(other,'P051','participant');
  perform public.collection_publish_v1(s,instrument,0,d);
  occ:=public.collection_create_occasion_v1(s,'Baseline'); task:=public.collection_schedule_v1(s,u,occ,instrument,1);
  perform public.collection_record_v1(s,task,0,'{"score":{"state":"observed","value":12345}}');
  perform public.collection_record_v1(s,task,1,'{"score":{"state":"missing","reason":"declined"}}','PRIVATE CORRECTION');
  perform public.collection_schedule_v1(s,u,public.collection_create_occasion_v1(s,'Follow-up'),instrument,1);
  result:=public.research_units_overview_v1(s,'','all',0,u);
  if result->'totals' is distinct from '{"units":52,"scheduled":2,"recorded":1}'::jsonb or result->>'matched' is distinct from '52' or jsonb_array_length(result->'units')<>50 then raise exception 'Study totals or first page wrong'; end if;
  if result#>>'{selected,id}' is distinct from u::text or result#>>'{selected,parent_research_id}' is distinct from 'ZZ_SCHOOL' or result#>>'{selected,parent_id}' is distinct from parent::text then raise exception 'Selected or parent identity wrong'; end if;
  if jsonb_array_length(result->'tasks')<>2 or not exists(select 1 from jsonb_array_elements(result->'tasks') e where e->>'id'=task::text and e->>'revision'='2') or not exists(select 1 from jsonb_array_elements(result->'tasks') e where e->>'revision'='0') then raise exception 'Task revisions or unrecorded state wrong'; end if;
  if exists(select 1 from jsonb_array_elements(result->'tasks') e where e - array['id','occasion','title','instrument_version','revision','created_at'] <> '{}'::jsonb) or result::text like '%PRIVATE CORRECTION%' or result::text like '%"answers"%' then raise exception 'Unexpected task payload'; end if;
  result:=public.research_units_overview_v1(s,'','all',50);
  if jsonb_array_length(result->'units')<>2 or result#>>'{units,0,id}' is distinct from u::text then raise exception 'Registry paging wrong'; end if;
  result:=public.research_units_overview_v1(s,'p051','unrecorded');
  if result->>'matched' is distinct from '1' or result#>>'{units,0,id}' is distinct from u::text then raise exception 'Search or activity filter wrong'; end if;
  if public.research_units_overview_v1(s,'','unscheduled')->>'matched' is distinct from '51' then raise exception 'Unscheduled filter wrong'; end if;
  if public.research_units_overview_v1(s,'','recorded')->>'matched' is distinct from '0' then raise exception 'All recorded filter wrong'; end if;
  if public.research_units_overview_v1(s,'','all',0,foreign_unit)->'selected' is distinct from 'null'::jsonb or public.research_units_overview_v1(s,'','all',0,foreign_unit)->'tasks' is distinct from '[]'::jsonb then raise exception 'Cross-Study unit leak'; end if;
  if public.research_units_overview_v1(s,'','all',0,u,50)->'tasks' is distinct from '[]'::jsonb then raise exception 'Task pagination wrong'; end if;
  if public.collection_list_v1(s,'units',50)->0->>'id' is distinct from u::text then raise exception 'Collection identity continuity wrong'; end if;
  begin perform public.research_units_overview_v1(encrypted); raise exception 'Encrypted Study access allowed'; exception when insufficient_privilege then null; end;
  begin perform public.research_units_overview_v1(s,'','invalid'); raise exception 'Invalid progress allowed'; exception when invalid_parameter_value then null; end;
  execute 'reset role'; select charged_bytes into used from blindstats_collection.usage where study_id=s;
  execute 'set local role authenticated'; perform public.research_units_overview_v1(s); perform public.research_units_overview_v1(s,'P','all',0,u);
  execute 'reset role';
  if (select charged_bytes from blindstats_collection.usage where study_id=s) is distinct from used or (select count(*) from blindstats_collection.units where study_id=s)<>52 or (select count(*) from blindstats_collection.responses where study_id=s)<>2 then raise exception 'Read projection changed scientific records or usage'; end if;
  foreach foreign_unit in array array[b,c,outsider] loop
   perform set_config('request.jwt.claim.sub',foreign_unit::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',foreign_unit,'role','authenticated')::text,true); execute 'set local role authenticated';
   begin perform public.research_units_overview_v1(s); raise exception 'Unauthorized projection allowed'; exception when insufficient_privilege then null; end;
   execute 'reset role';
  end loop;
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  update public.studies set lifecycle='archived' where id=s;
  if public.research_units_overview_v1(s)->'totals' is distinct from '{"units":52,"scheduled":2,"recorded":1}'::jsonb then raise exception 'Archived read changed'; end if;
  begin perform public.collection_register_unit_v1(s,'blocked','participant'); raise exception using errcode='XX000',message='Archived write allowed'; exception when sqlstate 'P0001' then null; end;
  execute 'reset role'; raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then raise notice 'V58 RESEARCH UNITS FOUNDATION SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
