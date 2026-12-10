-- Development operator only. Synthetic fixtures always roll back.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s uuid; other uuid; encrypted uuid;
 ins uuid:=gen_random_uuid(); o uuid; f uuid; u uuid; t uuid; i integer;
 snap jsonb; legacy jsonb; got jsonb; ids text[];
 d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"}]}';
 ans jsonb:='{"score":{"state":"observed","value":1}}';
 corrected jsonb:='{"score":{"state":"observed","value":2}}';
begin
 begin
  if has_function_privilege('anon','public.collection_search_units_v1(uuid,text,integer)','EXECUTE') or has_function_privilege('service_role','public.collection_search_units_v1(uuid,text,integer)','EXECUTE') or has_function_privilege('anon','public.collection_export_v2(uuid,uuid,integer,uuid,text[])','EXECUTE') or has_function_privilege('service_role','public.collection_export_v2(uuid,uuid,integer,uuid,text[])','EXECUTE') then raise exception 'Exact filter privileges too broad'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{}'),(b,b::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Exact export '||a::text);
  select id into s from public.studies where name='[INTEGRATION TEST] Exact export '||a::text;
  insert into public.studies(name) values('[INTEGRATION TEST] Other exact export '||a::text);
  select id into other from public.studies where name='[INTEGRATION TEST] Other exact export '||a::text;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] Encrypted exact export '||a::text,'recipient_e2ee_v1');
  select id into encrypted from public.studies where name='[INTEGRATION TEST] Encrypted exact export '||a::text;
  perform public.collection_register_unit_v1(other,'ForeignOnly','participant');
  perform public.collection_publish_v1(s,ins,0,d);
  o:=public.collection_create_occasion_v1(s,'Baseline'); f:=public.collection_create_occasion_v1(s,'Follow-up');
  for i in 1..60 loop
   u:=public.collection_register_unit_v1(s,lpad(i::text,3,'0'),'participant');
   if i<=10 or i=57 then
    t:=public.collection_schedule_v1(s,u,o,ins,1);
    if i=2 then
     perform public.collection_record_v1(s,t,0,ans);
     perform public.collection_record_v1(s,t,1,corrected,'Synthetic correction');
     perform public.collection_schedule_v1(s,u,f,ins,1);
    end if;
   end if;
  end loop;
  u:=public.collection_register_unit_v1(s,'0020','participant');
  perform public.collection_schedule_v1(s,u,o,ins,1);
  perform public.collection_register_unit_v1(s,'Unit_X','participant');
  got:=public.collection_search_units_v1(s);
  if jsonb_array_length(got)<>51 or got#>>'{0,research_id}'<>'001' then raise exception 'First page incorrect'; end if;
  got:=public.collection_search_units_v1(s,'',50);
  if jsonb_array_length(got)<>12 or not exists(select 1 from jsonb_array_elements(got) x where x->>'research_id'='057') then raise exception 'Second page incorrect'; end if;
  got:=public.collection_search_units_v1(s,'unit_');
  if jsonb_array_length(got)<>1 or got#>>'{0,research_id}'<>'Unit_X' or public.collection_search_units_v1(s,'%')<>'[]'::jsonb or public.collection_search_units_v1(s,'ForeignOnly')<>'[]'::jsonb then raise exception 'Literal, case-insensitive Study search incorrect'; end if;
  snap:=public.collection_export_v2(s,ins,1,o,array['057','002','010','004']);
  if snap->'research_ids' is distinct from '["002","004","010","057"]'::jsonb or jsonb_array_length(snap->'rows')<>4 or snap#>>'{rows,0,research_id}'<>'002' or snap#>'{rows,0,answers}' is distinct from corrected or snap#>>'{rows,0,revision}'<>'2' or snap#>>'{rows,1,revision}'<>'0' or snap ? 'assignment_workflow_id' then raise exception 'Exact ID snapshot incorrect'; end if;
  if exists(select 1 from jsonb_array_elements(snap->'rows') x where x->>'research_id' not in ('002','004','010','057') or x->>'occasion_id'<>o::text or x ? 'assignment_unit_research_id') then raise exception 'Unselected unit, occasion or linkage leaked'; end if;
  if jsonb_array_length(public.collection_export_v2(s,ins,1,null,array['002','004','010','057'])->'rows')<>5 then raise exception 'All-occasion filter failed'; end if;
  snap:=public.collection_export_v2(s,ins,1,null,array['060']);
  if snap->'research_ids' is distinct from '["060"]'::jsonb or snap->'rows' is distinct from '[]'::jsonb then raise exception 'Registered unit without tasks not preserved'; end if;
  snap:=public.collection_export_v2(s,ins,1); legacy:=public.collection_export_v1(s,ins,1);
  if snap->'research_ids' is distinct from 'null'::jsonb or snap->'rows' is distinct from legacy->'rows' then raise exception 'Unfiltered snapshot changed'; end if;
  if jsonb_array_length(public.collection_export_v1(s,ins,1,o,'002')->'rows')<>2 then raise exception 'Legacy prefix RPC changed'; end if;
  foreach ids slice 1 in array array[array['002','002'],array['002',null],array['002','bad id'],array['002','ForeignOnly']] loop
   begin
    perform public.collection_export_v2(s,ins,1,null,ids);
    raise exception using errcode='XX000',message='Invalid selection accepted';
   exception when sqlstate 'P0001' then null; end;
  end loop;
  begin
   perform public.collection_export_v2(s,ins,1,null,array[]::text[]);
   raise exception using errcode='XX000',message='Empty selection silently exported all';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_export_v2(s,ins,1,null,array_fill('002'::text,array[1001]));
   raise exception using errcode='XX000',message='Oversized selection accepted';
  exception when sqlstate 'P0001' then null; end;
  begin
   perform public.collection_search_units_v1(encrypted);
   raise exception using errcode='XX000',message='Recipient-only search accepted';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_export_v2(encrypted,ins,1);
   raise exception using errcode='XX000',message='Recipient-only export accepted';
  exception when insufficient_privilege then null; end;
  update public.studies set lifecycle='archived' where id=s;
  if jsonb_array_length(public.collection_search_units_v1(s,'002'))<>2 or jsonb_array_length(public.collection_export_v2(s,ins,1,o,array['002'])->'rows')<>1 then raise exception 'Archived read/export failed'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  begin
   perform public.collection_search_units_v1(s);
   raise exception using errcode='XX000',message='Unauthorized registry search';
  exception when insufficient_privilege then null; end;
  begin
   perform public.collection_export_v2(s,ins,1);
   raise exception using errcode='XX000',message='Unauthorized export';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V50.1 EXACT COLLECTION EXPORT SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
