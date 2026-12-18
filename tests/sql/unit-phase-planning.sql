-- Synthetic Development regression only. One subtransaction, deliberate rollback.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; encrypted uuid; parent uuid; u uuid; u2 uuid; foreign_unit uuid; actor uuid;
 pid uuid:=gen_random_uuid(); lid uuid; original jsonb; content jsonb; spec jsonb; x jsonb; y jsonb; h jsonb;
 cost bigint; signature text;
begin
 begin
  foreach signature in array array['public.research_units_overview_v2(uuid,text,text,integer,uuid,integer,text,uuid,text,text)',
   'public.unit_phases_apply_v1(uuid,uuid[],jsonb)','public.unit_phase_change_v1(uuid,uuid,text,uuid,integer,text,jsonb,text)',
   'public.unit_phase_history_v1(uuid,uuid,text,uuid,integer)'] loop
   if has_function_privilege('anon',signature,'EXECUTE') or has_function_privilege('service_role',signature,'EXECUTE')
    or not has_function_privilege('authenticated',signature,'EXECUTE') then raise exception 'Phase grants wrong'; end if;
  end loop;
  if has_table_privilege('authenticated','blindstats_collection.phase_revisions','SELECT')
    or has_function_privilege('authenticated','blindstats_collection.phase_choices(uuid,integer)','EXECUTE') then raise exception 'Private access leak'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data)
   select k,k::text||'@example.invalid','authenticated','authenticated','{}'::jsonb from unnest(array[a,b,c,outsider]) k;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.studies(name) values('[INTEGRATION TEST] Phases '||a); select id into s from public.studies where name='[INTEGRATION TEST] Phases '||a;
  insert into public.studies(name) values('[INTEGRATION TEST] Other '||a); select id into other from public.studies where name='[INTEGRATION TEST] Other '||a;
  insert into public.studies(name,file_protection) values('[INTEGRATION TEST] E2EE '||a,'recipient_e2ee_v1'); select id into encrypted from public.studies where name='[INTEGRATION TEST] E2EE '||a;
  insert into public.study_memberships(study_id,user_id) values(s,b),(s,c);
  insert into public.study_capabilities(study_id,user_id,capability) values(s,b,'study.manage'),(s,b,'membership.manage'),(s,b,'capability.manage'),(s,c,'analysis.lock');
  parent:=public.collection_register_unit_v1(s,'Site','Site');
  u:=public.collection_register_unit_v1(s,'P1','Plant',parent);
  u2:=public.collection_register_unit_v1(s,'P2','Plant',parent);
  foreign_unit:=public.collection_register_unit_v1(other,'P1','Plant');
  x:=public.research_units_overview_v2(s);
  if x#>'{phases,choices}' is distinct from '[]'::jsonb or x#>>'{phases,withPlans}' is distinct from '0' then raise exception 'Nonempty'; end if;
  execute 'reset role';
  if exists(select 1 from blindstats_collection.phase_revisions where study_id=s) or exists(select 1 from blindstats_collection.local_phases where study_id=s) then raise exception 'Persistent read'; end if;
  select charged_bytes into cost from blindstats_collection.usage where study_id=s;
  execute 'set local role authenticated';
  spec:='[{"source":"new","name":"Incubation","unit":"Days","start":"2025-01-02","end":null,"duration":2,"suggested":null}]';
  begin perform public.unit_phases_apply_v1(s,array[u,foreign_unit],spec);raise exception 'Foreign unit';exception when invalid_parameter_value then null;end;
  begin perform public.unit_phases_apply_v1(s,array[u,u],spec);raise exception 'Duplicate unit';exception when invalid_parameter_value then null;end;
  begin perform public.unit_phases_apply_v1(s,array[u],spec||'[{"source":"new","name":"Bad","unit":"Hours","duration":-1,"start":null,"end":null,"suggested":null}]');
    raise exception 'Invalid batch'; exception when invalid_parameter_value then null;end;
  execute 'reset role';
  if (select charged_bytes from blindstats_collection.usage where study_id=s)<>cost or exists(select 1 from blindstats_collection.local_phases where study_id=s) then raise exception 'Partial write'; end if;
  execute 'set local role authenticated';
  perform public.unit_phases_apply_v1(s,array[u],spec);
  x:=public.research_units_overview_v2(s,p_unit_id=>u);
  lid:=(x#>>'{phases,entries,0,phase_id}')::uuid;
  if lid is null or x#>'{phases,choices,0,rule}' is distinct from '{"unit":"Days"}'::jsonb then raise exception 'Individual decision shared'; end if;
  spec:=jsonb_build_array(jsonb_build_object('source','local','id',lid,'version',null,'unit','Days','duration',null,'start',null,'end',null));
  x:=public.unit_phases_apply_v1(s,array[u,u2],spec);
  if x is distinct from '{"added":1,"kept":1}'::jsonb then raise exception 'Apply counts';end if;
  perform public.unit_phase_change_v1(s,u2,'local',lid,1,'remove','{}','Wrong selection');
  if public.research_units_overview_v2(s,p_phase=>'none')->>'matched'<>'2' then raise exception 'Removed counted';end if;
  perform public.unit_phase_change_v1(s,u2,'local',lid,2,'restore','{}','Confirmed plan');
  content:='{"background": {"status": "unspecified", "fields": {"rationale": ""}, "notes": "", "extras": [], "records": []}, "questions": {"status": "unspecified", "fields": {"questions": "", "hypotheses": ""}, "notes": "", "extras": [], "records": []}, "design": {"status": "specified", "fields": {"design": ""}, "notes": "", "extras": [], "records": [{"id": "11111111-1111-4111-8111-111111111111", "kind": "phase", "name": "Observation", "notes": "", "extras": [], "values": {}}]}, "population": {"status": "unspecified", "fields": {"population": "", "recruitment": "", "sample": ""}, "notes": "", "extras": [], "records": []}, "team": {"status": "unspecified", "fields": {"roles": ""}, "notes": "", "extras": [], "records": []}, "assignment": {"status": "unspecified", "fields": {"plan": ""}, "notes": "", "extras": [], "records": []}, "collection": {"status": "unspecified", "fields": {"outcomes": "", "instruments": "", "occasions": ""}, "notes": "", "extras": [], "records": []}, "blinding": {"status": "unspecified", "fields": {"strategy": ""}, "notes": "", "extras": [], "records": []}, "analysis": {"status": "unspecified", "fields": {"approach": "", "decisions": ""}, "notes": "", "extras": [], "records": []}, "ethics": {"status": "unspecified", "fields": {"governance": ""}, "notes": "", "extras": [], "records": []}, "reporting": {"status": "unspecified", "fields": {"reporting": ""}, "notes": "", "extras": [], "records": []}}'::jsonb;
  content:=jsonb_set(content,'{design,records}',jsonb_build_array(jsonb_build_object('id',pid,'name','Field study','kind','phase','values',
    '{"durationMode":"Range","durationUnit":"Days","minimum":5,"maximum":10,"description":"RESTRICTED TEXT"}'::jsonb,'notes','RESTRICTED NOTES','extras','[]'::jsonb)));
  perform public.protocol_save_v2(s,0,content);
  if jsonb_array_length(public.research_units_overview_v2(s)#>'{phases,choices}')<>1 then raise exception 'Draft exposed'; end if;
  perform public.protocol_commit_v1(s,1,'');
  original:=public.protocol_get_v1(s)#>'{versions,0}';
  x:=public.research_units_overview_v2(s);
  if x::text like '%RESTRICTED%' or x#>'{phases,choices,0,rule}' is distinct from '{"unit":"Days","min":5,"max":10}'::jsonb then raise exception 'Bad projection %',x;end if;
  spec:=jsonb_build_array(jsonb_build_object('source','protocol','id',pid,'version',1,'unit','Days','duration',null,'start',null,'end',null));
  begin perform public.unit_phases_apply_v1(s,array[u],jsonb_set(spec,'{0,unit}','"Hours"'));raise exception 'Unit mismatch';exception when serialization_failure then null;end;
  begin perform public.unit_phases_apply_v1(s,array[u],jsonb_set(spec,'{0,actual_start}','"2025-01-01"'));raise exception 'Actual in bulk';exception when invalid_parameter_value then null;end;
  perform public.unit_phases_apply_v1(s,array[u,u2],spec);
  x:=public.research_units_overview_v2(s,p_unit_id=>u,p_parent=>parent,p_type=>'Plant',p_phase=>'undated');
  if x->>'matched' is distinct from '2' or x#>>'{phases,withPlans}' is distinct from '2' or x#>>'{phases,entries,1,duration}' is not null then raise exception 'Missing range default incorrectly set %',x;end if;
  perform public.unit_phase_change_v1(s,u,'protocol',pid,1,'plan','{"start":"2025-02-01","end":"2025-02-06","duration":6}');
  begin perform public.unit_phase_change_v1(s,u,'protocol',pid,1,'plan','{"start":null,"end":null,"duration":7}');raise exception 'Stale edit';exception when serialization_failure then null;end;
  begin perform public.unit_phase_change_v1(s,u,'protocol',pid,2,'actual','{"start":null,"end":"2025-02-03"}');raise exception 'End without start';exception when invalid_parameter_value then null;end;
  begin perform public.unit_phase_change_v1(s,u,'protocol',pid,2,'actual','{"start":"9999-01-01","end":null}');raise exception 'Future date';exception when invalid_parameter_value then null;end;
  perform public.unit_phase_change_v1(s,u,'protocol',pid,2,'actual','{"start":"2025-02-02","end":null}');
  x:=public.research_units_overview_v2(s,p_phase=>'open');
  if x->>'matched' is distinct from '1' or x#>>'{units,0,open_names,0}' is distinct from 'Field study' or x#>>'{phases,withOpen}' is distinct from '1' then raise exception 'Open counts %',x;end if;
  begin perform public.unit_phase_change_v1(s,u,'protocol',pid,3,'remove','{}','Invalid removal');raise exception 'Removed started phase';exception when invalid_parameter_value then null;end;
  perform public.unit_phase_change_v1(s,u,'protocol',pid,3,'actual','{"start":"2025-02-02","end":"2025-02-08"}');
  begin perform public.unit_phase_change_v1(s,u,'protocol',pid,4,'actual','{"start":"2025-02-01","end":"2025-02-08"}');raise exception 'Unexplained correction';exception when invalid_parameter_value then null;end;
  perform public.unit_phase_change_v1(s,u,'protocol',pid,4,'actual','{"start":"2025-02-01","end":"2025-02-08"}','Source correction');
  h:=public.unit_phase_history_v1(s,u,'protocol',pid);
  if jsonb_array_length(h)<>5 or h#>>'{0,actual_start}' is distinct from '2025-02-01' or h#>>'{1,actual_start}' is distinct from '2025-02-02'
   or h#>>'{0,duration}' is distinct from '6' or h#>>'{0,planned_end}' is distinct from '2025-02-06'
   or h#>>'{4,duration}' is not null or h#>>'{0,reason}' is distinct from 'Source correction' then raise exception 'History wrong %',h;end if;
  if public.unit_phase_history_v1(s,foreign_unit,'protocol',pid)<>'[]'::jsonb then raise exception 'Foreign history';end if;
  perform public.protocol_save_v2(s,2,jsonb_set(content,'{design,records,0,name}','"Amended name"'));
  perform public.protocol_commit_v1(s,3,'Change label');
  begin perform public.unit_phases_apply_v1(s,array[parent],spec);raise exception 'Old protocol accepted';exception when serialization_failure then null;end;
  x:=public.unit_phases_apply_v1(s,array[u,parent],jsonb_set(spec,'{0,version}','2'));
  if x is distinct from '{"added":1,"kept":1}'::jsonb then raise exception 'Amendment overwrote an entry';end if;
  y:=public.research_units_overview_v2(s,p_unit_id=>u,p_phase=>'ended');
  if y->>'matched' is distinct from '1' or y#>>'{phases,entries,1,name}' is distinct from 'Field study' or y#>>'{phases,choices,0,name}' is distinct from 'Amended name'
   or public.protocol_get_v1(s)#>'{versions,1}' is distinct from original then raise exception 'Commitment changed %',y;end if;
  x:=public.research_units_overview_v2(s,p_focus=>'1:'||pid::text,p_phase=>'ended');
  if x->>'matched' is distinct from '1' or x#>>'{units,0,focus,duration}' is distinct from '6' or x#>>'{units,0,focus,actualEnd}' is distinct from '2025-02-08'
    or jsonb_array_length(x#>'{phases,catalog}')<>3 or x#>>'{phases,withPlans}' is distinct from '3' then raise exception 'Focused filter %',x;end if;
  x:=public.research_units_overview_v2(s,p_focus=>'2:'||pid::text);
  if x->>'matched' is distinct from '1' or x#>>'{units,0,research_id}' is distinct from 'Site' then raise exception 'Merged versions'; end if;
  perform public.unit_phases_apply_v1(s,array[u2],'[{"source":"new","name":"Date only","unit":null,"duration":null,"suggested":null,"start":"2025-03-01","end":null}]');
  x:=public.research_units_overview_v2(s,p_unit_id=>u2);
  select (v->>'phase_id')::uuid into lid from jsonb_array_elements(x#>'{phases,entries}') v where v->>'name'='Date only';
  if lid is null then raise exception 'Date only entry missing'; end if;
  perform public.unit_phase_change_v1(s,u2,'local',lid,1,'plan','{"unit":"Days","duration":2,"start":"2025-03-01","end":null}');
  if public.unit_phase_history_v1(s,u2,'local',lid)#>>'{0,time_unit}' is distinct from 'Days' then raise exception 'Delayed duration';end if;
  begin perform public.unit_phases_apply_v1(s,array[u],jsonb_set(jsonb_set(spec,'{0,version}','2'),'{0,unit}','null'));raise exception 'Null source unit accepted';exception when serialization_failure then null;end;
  begin perform public.research_units_overview_v2(encrypted);raise exception 'Encrypted access';exception when insufficient_privilege then null;end;
  begin perform public.unit_phases_apply_v1(encrypted,array[u],spec);raise exception 'Encrypted write';exception when insufficient_privilege then null;end;
  execute 'reset role';
  if (select charged_bytes from blindstats_collection.usage where study_id=s)<=cost then raise exception 'Missing usage';end if;
  foreach actor in array array[b,c,outsider] loop
   perform set_config('request.jwt.claim.sub',actor::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
   execute 'set local role authenticated';
   if actor=b then
    if public.research_units_overview_v2(s,p_phase=>'ended') is distinct from public.research_units_overview_v1(s) then raise exception 'Administrator inference';end if;
   else begin perform public.research_units_overview_v2(s);raise exception 'Unauthorized overview';exception when insufficient_privilege then null;end;
   end if;
   begin perform public.unit_phase_history_v1(s,u,'protocol',pid);raise exception 'Unauthorized history';exception when insufficient_privilege then null;end;
   begin perform public.unit_phases_apply_v1(s,array[u],spec);raise exception 'Unauthorized apply';exception when insufficient_privilege then null;end;
   begin perform public.unit_phase_change_v1(s,u,'protocol',pid,5,'actual','{}');raise exception 'Unauthorized change';exception when insufficient_privilege then null;end;
   execute 'reset role';
  end loop;
  perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  update public.studies set lifecycle='archived' where id=s;
  if public.unit_phase_history_v1(s,u,'protocol',pid) is distinct from h or public.research_units_overview_v2(s)#>'{phases,choices}' is distinct from '[]'::jsonb then raise exception 'Archived projection';end if;
  begin perform public.unit_phases_apply_v1(s,array[u],spec);raise exception 'Archived write';exception when invalid_parameter_value then null;end;
  begin perform public.unit_phase_change_v1(s,u,'protocol',pid,5,'actual','{}');raise exception 'Archived change';exception when invalid_parameter_value then null;end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  if sqlerrm<>'rollback synthetic fixtures' then raise;end if;
  raise notice 'V61 UNIT PHASE PLANNING SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
