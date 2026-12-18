-- Synthetic Development regression only. One subtransaction, deliberate rollback.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 s uuid; other uuid; encrypted uuid; parent uuid; u uuid; u2 uuid; foreign_unit uuid; actor uuid;
 pid uuid:=gen_random_uuid(); lid uuid; original jsonb; content jsonb; spec jsonb; x jsonb; y jsonb; h jsonb;
 d jsonb:='{"schemaVersion":1,"title":"Synthetic outcome","items":[{"id":"score","label":"Score","type":"integer"},{"id":"choice","label":"Choice","type":"single_choice","options":[{"id":"a","label":"A","code":0},{"id":"b","label":"B","code":1}]}]}';
 answers jsonb:='{"score":{"state":"observed","value":0},"choice":{"state":"missing","reason":"declined"}}';
 occ uuid; ins uuid:=gen_random_uuid(); task uuid; rid uuid:=gen_random_uuid();
begin
 begin
  if has_table_privilege('authenticated','blindstats_collection.assessment_dates','SELECT')
  or has_function_privilege('anon','public.assessment_report_v1(uuid,uuid[])','EXECUTE')
  or has_function_privilege('service_role','public.assessment_apply_v1(uuid,uuid[],jsonb)','EXECUTE') then raise exception 'Access leak'; end if;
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
  content:='{"background": {"status": "unspecified", "fields": {"rationale": ""}, "notes": "", "extras": [], "records": []}, "questions": {"status": "unspecified", "fields": {"questions": "", "hypotheses": ""}, "notes": "", "extras": [], "records": []}, "design": {"status": "specified", "fields": {"design": ""}, "notes": "", "extras": [], "records": [{"id": "11111111-1111-4111-8111-111111111111", "kind": "phase", "name": "Observation", "notes": "", "extras": [], "values": {}}]}, "population": {"status": "unspecified", "fields": {"population": "", "recruitment": "", "sample": ""}, "notes": "", "extras": [], "records": []}, "team": {"status": "unspecified", "fields": {"roles": ""}, "notes": "", "extras": [], "records": []}, "assignment": {"status": "unspecified", "fields": {"plan": ""}, "notes": "", "extras": [], "records": []}, "collection": {"status": "unspecified", "fields": {"outcomes": "", "instruments": "", "occasions": ""}, "notes": "", "extras": [], "records": []}, "blinding": {"status": "unspecified", "fields": {"strategy": ""}, "notes": "", "extras": [], "records": []}, "analysis": {"status": "unspecified", "fields": {"approach": "", "decisions": ""}, "notes": "", "extras": [], "records": []}, "ethics": {"status": "unspecified", "fields": {"governance": ""}, "notes": "", "extras": [], "records": []}, "reporting": {"status": "unspecified", "fields": {"reporting": ""}, "notes": "", "extras": [], "records": []}}'::jsonb;
  content:=jsonb_set(content,'{design,records}',jsonb_build_array(jsonb_build_object('id',pid,'name','Field study','kind','phase','values',
    '{"durationMode":"Range","durationUnit":"Days","minimum":5,"maximum":10,"description":"RESTRICTED TEXT"}'::jsonb,'notes','RESTRICTED NOTES','extras','[]'::jsonb)));
  content:=jsonb_set(jsonb_set(content,'{collection,status}','"specified"'),'{collection,records}',jsonb_build_array(jsonb_build_object(
   'kind','occasion','id',rid,'name','Exit','notes','','extras','[]'::jsonb,
   'values',jsonb_build_object('phases',jsonb_build_array(pid),'assessmentAnchor','Planned end','offsetDays',2))));
  begin perform public.protocol_save_v2(s,0,jsonb_set(content,'{collection,records,0,values,offsetDays}','1.5'));
   raise exception 'Fractional offset';exception when invalid_parameter_value then null;end;
  content:=jsonb_set(content,'{collection,records}',(content#>'{collection,records}')||jsonb_build_array(
   jsonb_build_object('kind','occasion','id',gen_random_uuid(),'name','Followup','notes','','extras','[]'::jsonb,
    'values',jsonb_build_object('phases',jsonb_build_array(pid),'assessmentAnchor','Actual start','offsetDays',-1))));
  perform public.protocol_save_v2(s,0,content);
  if public.assessment_options_v1(s)->'rules' is distinct from '[]'::jsonb then raise exception 'Draft exposed';end if;
  perform public.protocol_commit_v1(s,1,'');
  original:=public.protocol_get_v1(s)#>'{versions,0}';
  spec:=jsonb_build_array(jsonb_build_object('source','protocol','id',pid,'version',1,'unit','Days','duration',null,'start',null,'end',null));
  perform public.unit_phases_apply_v1(s,array[u,u2],spec);
  perform public.unit_phase_change_v1(s,u,'protocol',pid,1,'plan','{"start":"2025-02-01","end":"2025-02-06","duration":6}');
  perform public.collection_publish_v1(s,ins,0,d);
  occ:=public.collection_create_occasion_v1(s,'Exit');
  task:=public.collection_schedule_v1(s,u,occ,ins,1);
  spec:=jsonb_build_object('occasion',occ,'instrument',ins,'version',1,'rule',rid,'protocol',1,'date',null);
  begin perform public.assessment_preview_v1(s,array[foreign_unit],spec);raise exception 'Foreign unit';exception when invalid_parameter_value then null;end;
  x:=public.assessment_preview_v1(s,array[u,u2,parent],spec);
  if x#>>'{rows,0,action}' is distinct from 'Use existing task' or x#>>'{rows,0,date}' is distinct from '2025-02-08'
    or x#>>'{rows,1,date}' is not null or x#>>'{rows,2,action}' is distinct from 'No matching phase'
    or jsonb_array_length(public.assessment_report_v1(s)->'rows')<>1 then raise exception 'Preview %',x;end if;
  if public.assessment_apply_v1(s,array[u,u2,parent],x)<>2 then raise exception 'Apply count';end if;
  begin perform public.assessment_apply_v1(s,array[u,u2,parent],x);raise exception 'Replay';exception when serialization_failure then null;end;
  perform public.assessment_revise_v1(s,task,1,'2025-02-09','Individual plan',x#>'{rows,0,basis}');
  begin perform public.assessment_revise_v1(s,task,1,'2025-02-10','Old',x#>'{rows,0,basis}');raise exception 'Stale';exception when serialization_failure then null;end;
  perform public.unit_phase_change_v1(s,u,'protocol',pid,2,'plan','{"start":"2025-02-01","end":"2025-02-09","duration":9}');
  begin perform public.assessment_revise_v1(s,task,2,'2025-02-10','Stale suggestion',x#>'{rows,0,basis}');raise exception 'Stale basis';exception when serialization_failure then null;end;
  perform public.collection_record_v1(s,task,0,answers);
  begin perform public.assessment_revise_v1(s,task,2,'2025-02-10','After response',x#>'{rows,0,basis}');raise exception 'Recorded';exception when serialization_failure then null;end;
  y:=public.assessment_report_v1(s);
  if jsonb_array_length(y->'rows')<>2 or y#>>'{rows,0,due}' is distinct from '2025-02-09' or y#>>'{rows,0,original}' is distinct from '2025-02-08'
   or y#>>'{rows,0,basis,suggestion}' is distinct from '2025-02-11' or y#>>'{rows,0,recorded}' is distinct from 'true'
   or y::text ~ 'score|declined|RESTRICTED' or public.protocol_get_v1(s)#>'{versions,0}' is distinct from original then raise exception 'Report %',y;end if;
  h:=public.assessment_history_v1(s,task);
  if jsonb_array_length(h)<>2 or h#>>'{0,reason}' is distinct from 'Individual plan' then raise exception 'History';end if;
  occ:=public.collection_create_occasion_v1(s,'Followup');
  spec:=spec||jsonb_build_object('occasion',occ,'rule',content#>>'{collection,records,1,id}');
  x:=public.assessment_preview_v1(s,array[u],spec);
  if x#>>'{rows,0,date}' is not null or public.assessment_apply_v1(s,array[u],x)<>1 then raise exception 'Inferred actual';end if;
  perform public.unit_phase_change_v1(s,u,'protocol',pid,3,'actual','{"start":"2025-02-02","end":null}');
  y:=public.assessment_report_v1(s,array[u]);
  if y#>>'{rows,1,basis,suggestion}' is distinct from '2025-02-01' or y#>>'{rows,1,due}' is not null then raise exception 'Auto change %',y;end if;
  spec:=spec||'{"rule":null,"protocol":null,"date":"2025-03-03"}';
  x:=public.assessment_preview_v1(s,array[parent],spec);
  if public.assessment_apply_v1(s,array[parent],x)<>1 then raise exception 'Manual';end if;
  begin perform public.assessment_report_v1(encrypted);raise exception 'E2EE';exception when insufficient_privilege then null;end;
  foreach actor in array array[b,c,outsider] loop
   perform set_config('request.jwt.claim.sub',actor::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
   begin perform public.assessment_report_v1(s);raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
   begin perform public.assessment_history_v1(s,task);raise exception 'History';exception when insufficient_privilege then null;end;
   begin perform public.assessment_apply_v1(s,array[parent],x);raise exception 'Write';exception when insufficient_privilege then null;end;
  end loop;
  perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  update public.studies set lifecycle='archived' where id=s;
  if public.assessment_history_v1(s,task) is distinct from h then raise exception 'Archive';end if;
  begin perform public.assessment_apply_v1(s,array[parent],x);raise exception 'Archived write';exception when invalid_parameter_value then null;end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  if sqlerrm<>'rollback synthetic fixtures' then raise;end if;
 end;
end; $test$;
