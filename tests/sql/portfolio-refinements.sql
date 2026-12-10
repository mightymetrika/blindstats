-- Development operator only; synthetic fixtures are rolled back.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); s uuid; s2 uuid; p uuid;
 title text:='Portfolio regression '||left(replace(a::text,'-',''),16); slug text; slug2 text; w jsonb; team jsonb; rpc text;
 tags jsonb:=jsonb_build_array(jsonb_build_object('user_id',b,'role','Methodology'));
begin
 begin
  foreach rpc in array array['public.get_study_team_v1(uuid)','public.add_study_member_v1(uuid,text)','public.save_study_public_project_v2(uuid,text,text,text,boolean,boolean)','public.submit_study_publication_v2(uuid,uuid,text,text,text,text,boolean,jsonb)','public.get_study_publication_workspace_v2(uuid)'] loop
   if has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE') or not has_function_privilege('authenticated',rpc,'EXECUTE') then raise exception 'Invalid grants: %',rpc; end if;
  end loop;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values
   (a,a::text||'@example.invalid','authenticated','authenticated','{"display_name":"Lead"}'),
   (b,b::text||'@example.invalid','authenticated','authenticated','{"display_name":"Contributor"}'),
   (c,c::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  insert into public.studies(name) values('Private Study '||a::text); select id into s from public.studies where name='Private Study '||a::text;
  insert into public.studies(name) values('Private other Study '||a::text); select id into s2 from public.studies where name='Private other Study '||a::text;
  if public.add_study_member_v1(s,b::text||'@example.invalid') is distinct from b then raise exception 'Wrong member added'; end if;
  perform public.add_study_member_v1(s,b::text||'@example.invalid');
  if (select count(*) from public.study_memberships where study_id=s and user_id=b)<>1 or exists(select 1 from public.study_capabilities where study_id=s and user_id=b) then raise exception 'Membership is not idempotent or granted capabilities'; end if;
  team:=public.get_study_team_v1(s);
  if team->>'can_add' is distinct from 'true' or jsonb_array_length(team->'members')<>2 then raise exception 'Manager roster incorrect'; end if;
  if not exists(select 1 from jsonb_array_elements(team->'members') e where e->>'id'=b::text and e->>'email'=(b::text||'@example.invalid')) then raise exception 'Manager email unavailable'; end if;
  perform public.save_study_public_project_v2(s,title,'Public summary',null,true,true);
  w:=public.get_study_publication_workspace_v2(s); slug:=w->'project'->>'slug';
  if slug is distinct from lower(replace(title,' ','-')) then raise exception 'Address not derived from public title'; end if;
  perform public.save_study_public_project_v2(s2,title,'',null,false,true);
  slug2:=public.get_study_publication_workspace_v2(s2)->'project'->>'slug';
  if slug2 is null or slug2=slug or slug2 !~ ('^'||slug||'-[0-9a-f]{12}$') then raise exception 'Address collision unresolved'; end if;
  perform public.save_study_public_project_v2(s,'Renamed public project','',null,true,true);
  if public.get_study_publication_workspace_v2(s)->'project'->>'slug' is distinct from slug then raise exception 'Address changed after rename'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  team:=public.get_study_team_v1(s);
  if team->>'can_add' is distinct from 'false' or jsonb_array_length(team->'members')<>2 or exists(select 1 from jsonb_array_elements(team->'members') e where e->>'email' is not null or e->>'name' like '%@example.invalid%') then raise exception 'Ordinary roster exposes emails or controls'; end if;
  begin perform public.add_study_member_v1(s,c::text||'@example.invalid'); raise exception 'Member added outsider'; exception when insufficient_privilege then null; end;
  begin perform public.get_study_team_v1(s2); raise exception 'Member read another Study'; exception when insufficient_privilege then null; end;
  begin perform public.save_study_public_project_v2(s,'Unauthorized','',null,true,true); raise exception 'Member edited public project'; exception when insufficient_privilege then null; end;
  begin perform public.submit_study_publication_v2(s,null,'Bad tag','other','',null,true,jsonb_build_array(jsonb_build_object('user_id',c,'role','Outsider'))); raise exception 'Outsider tagged'; exception when insufficient_privilege then null; end;
  begin perform public.submit_study_publication_v2(s,null,'Duplicate tag','other','',null,true,tags||tags); raise exception 'Duplicate tags accepted'; exception when invalid_parameter_value then null; end;
  p:=public.submit_study_publication_v2(s,null,'Public output','methodology','Safe summary',null,true,tags);
  w:=public.get_study_publication_workspace_v2(s);
  if jsonb_array_length(w->'members')<>2 or w->'publications'->0->'suggested_tags' is distinct from tags or w->>'can_manage' is distinct from 'false' then raise exception 'Contributor selection missing or manager access granted'; end if;
  if public.get_public_research_project_v1(slug)->'publications' is distinct from '[]'::jsonb then raise exception 'Pending suggestion published'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  w:=public.get_study_publication_workspace_v2(s);
  if w->'publications'->0->'suggested_tags' is distinct from tags then raise exception 'Reviewer did not receive suggestions'; end if;
  perform public.decide_study_publication_v1(s,p,'approve',null,tags,true);
  if public.get_public_research_project_v1(slug)->'publications'->0->'contributors' is distinct from '[]'::jsonb or public.get_public_research_project_v1(slug)::text like '%suggested_tags%' then raise exception 'Unconsented attribution or suggestions exposed'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',c::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.get_study_publication_workspace_v2(s); raise exception 'Outsider read workspace'; exception when insufficient_privilege then null; end;
  begin perform public.get_study_team_v1(s); raise exception 'Outsider read roster'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V51 PORTFOLIO REFINEMENTS SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
