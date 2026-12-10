-- Development operator only. All synthetic fixtures roll back.
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); s uuid; other_s uuid;
 p uuid; q uuid; replacement uuid; pending uuid; rejected uuid; pid text; got jsonb; before_public jsonb;
 slug text:='p-'||substr(replace(a::text,'-',''),1,24); handle text:='p'||substr(replace(b::text,'-',''),1,25); rpc text;
begin
 begin
  if has_schema_privilege('anon','blindstats_portfolio','USAGE') or has_schema_privilege('authenticated','blindstats_portfolio','USAGE') then raise exception 'Private schema exposed'; end if;
  foreach rpc in array array['public.save_study_public_project_v1(uuid,text,text,text,text,boolean,boolean)','public.set_study_disclosure_manager_v1(uuid,uuid,boolean)','public.submit_study_publication_v1(uuid,uuid,text,text,text,text,boolean,text)','public.decide_study_publication_v1(uuid,uuid,text,timestamptz,jsonb,boolean)','public.set_my_publication_attribution_v1(uuid,boolean,boolean)','public.get_study_publication_workspace_v1(uuid)','public.get_my_research_attributions_v1()'] loop
   if has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE') or not has_function_privilege('authenticated',rpc,'EXECUTE') then raise exception 'Invalid RPC privileges: %',rpc; end if;
  end loop;
  if not has_function_privilege('anon','public.get_public_research_project_v1(text)','EXECUTE') or not has_function_privilege('anon','public.get_public_research_contributions_v1(text)','EXECUTE') then raise exception 'Public grant missing'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{"display_name":"Private Lead"}'),(b,b::text||'@example.invalid','authenticated','authenticated','{"display_name":"Private Contributor"}'),(outsider,outsider::text||'@example.invalid','authenticated','authenticated','{}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  insert into public.studies(name) values('[PRIVATE] Study '||a::text); select id into s from public.studies where name='[PRIVATE] Study '||a::text;
  insert into public.studies(name) values('[PRIVATE] Other Study '||a::text); select id into other_s from public.studies where name='[PRIVATE] Other Study '||a::text;
  if not public.has_study_capability(s,'disclosure.manage') then raise exception 'Creator disclosure capability missing'; end if;
  insert into public.study_memberships(study_id,user_id) values(s,b);
  perform public.save_study_public_project_v1(s,slug,'Public project','Public summary','https://example.org/project',false,true);
  if public.get_public_research_project_v1(slug) is not null then raise exception 'Private project leaked'; end if;
  begin perform public.save_study_public_project_v1(other_s,slug,'Duplicate','',null,false,true); raise exception 'Duplicate slug accepted'; exception when unique_violation then null; end;
  begin perform public.save_study_public_project_v1(s,slug||'x','Changed','',null,true,true); raise exception 'Slug changed'; exception when invalid_parameter_value then null; end;
  begin perform public.save_study_public_project_v1(s,slug,'Public project','',null,true,false); raise exception 'Unacknowledged project published'; exception when invalid_parameter_value then null; end;
  perform public.save_study_public_project_v1(s,slug,'Public project','Public summary','https://example.org/project',true,true);
  pending:=public.submit_study_publication_v1(s,null,'Private pending title','other','Private pending text',null,true);
  if public.get_public_research_project_v1(slug)->'publications' is distinct from '[]'::jsonb then raise exception 'Pending publication leaked'; end if;
  -- Member can submit, but cannot publish or read another member's draft.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.save_my_research_profile_v1('Private Contributor',handle,'Public Contributor','','','',null,null,null,true);
  got:=public.get_study_publication_workspace_v1(s);
  if got->'publications' is distinct from '[]'::jsonb or got->'members' is distinct from '[]'::jsonb or got->>'can_manage' is distinct from 'false' then raise exception 'Member sees manager-only information'; end if;
  p:=public.submit_study_publication_v1(s,null,'Public instrument','instrument','Safe summary','https://example.org/instrument',true,'Private attribution suggestion');
  begin perform public.decide_study_publication_v1(s,p,'approve',null,'[]',true); raise exception 'Member approved own submission'; exception when insufficient_privilege then null; end;
  begin perform public.save_study_public_project_v1(s,slug,'Changed','',null,true,true); raise exception 'Member modified project'; exception when insufficient_privilege then null; end;
  begin perform public.decide_study_publication_v1(s,pending,'withdraw',null,'[]',false); raise exception 'Member withdrew another submission'; exception when insufficient_privilege then null; end;
  begin perform public.set_study_disclosure_manager_v1(s,b,true); raise exception 'Member self-granted disclosure'; exception when insufficient_privilege then null; end;
  begin perform public.submit_study_publication_v1(s,null,'Bad link','other','','https://a.example@evil.org',true); raise exception 'Unsafe link accepted'; exception when check_violation then null; end;
  rejected:=public.submit_study_publication_v1(s,null,'Withdraw me','other','',null,true);
  perform public.decide_study_publication_v1(s,rejected,'withdraw',null,'[]',false);
  -- Outsider cannot read private workspace or submit.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',outsider::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.get_study_publication_workspace_v1(s); raise exception 'Outsider read workspace'; exception when insufficient_privilege then null; end;
  begin perform public.submit_study_publication_v1(s,null,'Intrusion','other','',null,true); raise exception 'Outsider submitted'; exception when insufficient_privilege then null; end;
  begin perform public.set_my_publication_attribution_v1(p,true,true); raise exception 'Outsider adopted tag'; exception when insufficient_privilege then null; end;
  -- Manager approves exact version and only Study-member tags.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.decide_study_publication_v1(other_s,p,'approve',null,'[]',true); raise exception 'Cross-Study approval'; exception when insufficient_privilege then null; end;
  begin perform public.decide_study_publication_v1(s,p,'approve',null,jsonb_build_array(jsonb_build_object('user_id',outsider,'role','Outsider')),true); raise exception 'Foreign tag accepted'; exception when insufficient_privilege then null; end;
  begin perform public.decide_study_publication_v1(s,p,'approve',null,'[]',false); raise exception 'Unacknowledged approval'; exception when invalid_parameter_value then null; end;
  perform public.decide_study_publication_v1(s,p,'approve',null,jsonb_build_array(jsonb_build_object('user_id',b,'role','Methodology')),true);
  q:=public.submit_study_publication_v1(s,null,'Future release','publication','Embargoed',null,true);
  perform public.decide_study_publication_v1(s,q,'approve',now()+interval '1 day',jsonb_build_array(jsonb_build_object('user_id',b,'role','Writing')),true);
  perform public.decide_study_publication_v1(s,pending,'reject',null,'[]',false);
  got:=public.get_public_research_project_v1(slug); pid:=got#>>'{publications,0,public_id}';
  if jsonb_array_length(got->'publications')<>1 or got#>>'{publications,0,title}' is distinct from 'Public instrument' or got#>'{publications,0,contributors}' is distinct from '[]'::jsonb or pid is null then raise exception 'Approval or default consent incorrect'; end if;
  if (select array_agg(key order by key) from jsonb_object_keys(got) key) is distinct from array['description','external_url','publications','slug','title']::text[] then raise exception 'Public project field allowlist violated'; end if;
  if (select array_agg(key order by key) from jsonb_object_keys(got#>'{publications,0}') key) is distinct from array['category','contributors','description','external_url','public_id','title','version']::text[] then raise exception 'Public publication field allowlist violated'; end if;
  if got::text like '%'||s::text||'%' or got::text like '%'||p::text||'%' or got::text like '%'||b::text||'%' or got::text like '%PRIVATE%' or got::text like '%Embargoed%' or got::text like '%Private pending%' or got::text like '%Private attribution suggestion%' then raise exception 'Private data leaked'; end if;
  -- Grant/revoke independent capability. Existing member is not a sponsor or manager.
  perform public.set_study_disclosure_manager_v1(s,b,true);
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  if not public.has_study_capability(s,'disclosure.manage') or public.has_study_capability(s,'study.manage') then raise exception 'Delegation changed unrelated role'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.set_study_disclosure_manager_v1(s,b,false);
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  if public.has_study_capability(s,'disclosure.manage') then raise exception 'Delegation revocation failed'; end if;
  begin perform public.set_my_publication_attribution_v1(p,false,true); raise exception 'Inclusion without consent'; exception when invalid_parameter_value then null; end;
  perform public.set_my_publication_attribution_v1(p,true,false);
  if public.get_public_research_project_v1(slug)#>>'{publications,0,contributors,0,public_name}' is distinct from 'Public Contributor' or public.get_public_research_contributions_v1(handle) is distinct from '[]'::jsonb then raise exception 'Consent and profile inclusion conflated'; end if;
  perform public.set_my_publication_attribution_v1(p,true,true); perform public.set_my_publication_attribution_v1(q,true,true);
  got:=public.get_public_research_contributions_v1(handle);
  if jsonb_array_length(got)<>1 or got#>>'{0,public_id}' is distinct from pid or got#>>'{0,role}' is distinct from 'Methodology' then raise exception 'Profile link or embargo failed'; end if;
  perform public.save_my_research_profile_v1('Private Contributor',handle,'Public Contributor','','','',null,null,null,false);
  if public.get_public_research_contributions_v1(handle) is distinct from '[]'::jsonb or public.get_public_research_project_v1(slug)#>'{publications,0,contributors}' is distinct from '[]'::jsonb then raise exception 'Private profile attribution leaked'; end if;
  perform public.save_my_research_profile_v1('Private Contributor',handle,'Public Contributor','','','',null,null,null,true);
  before_public:=public.get_public_research_project_v1(slug);
  execute 'reset role'; perform set_config('request.jwt.claim.sub','',true); perform set_config('request.jwt.claims','{"role":"anon"}',true); execute 'set local role anon';
  if public.get_public_research_project_v1(upper(slug)) is distinct from before_public or jsonb_array_length(public.get_public_research_contributions_v1(handle))<>1 then raise exception 'Anonymous projection differs'; end if;
  begin perform public.get_study_publication_workspace_v1(s); raise exception 'Anonymous workspace read'; exception when insufficient_privilege then null; end;
  begin perform 1 from blindstats_portfolio.publications; raise exception 'Direct table access'; exception when insufficient_privilege then null; end;
  -- Project visibility suppresses all linked recognition, then restores it.
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.save_study_public_project_v1(s,slug,'Public project','Public summary','https://example.org/project',false,true);
  if public.get_public_research_project_v1(slug) is not null or public.get_public_research_contributions_v1(handle) is distinct from '[]'::jsonb then raise exception 'Project hide failed'; end if;
  perform public.save_study_public_project_v1(s,slug,'Public project','Public summary','https://example.org/project',true,true);
  replacement:=public.submit_study_publication_v1(s,p,'Public instrument revised','instrument','Revised summary',null,true);
  if public.get_public_research_project_v1(slug)#>>'{publications,0,title}' is distinct from 'Public instrument' then raise exception 'Pending revision displaced approval'; end if;
  perform public.decide_study_publication_v1(s,replacement,'approve',null,jsonb_build_array(jsonb_build_object('user_id',b,'role','Methodology revised')),true);
  if public.get_public_research_project_v1(slug)#>>'{publications,0,public_id}' is distinct from pid or public.get_public_research_project_v1(slug)#>>'{publications,0,version}' is distinct from '2' or public.get_public_research_contributions_v1(handle) is distinct from '[]'::jsonb then raise exception 'Replacement carried old consent or changed public identifier'; end if;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.set_my_publication_attribution_v1(p,true,true); raise exception 'Retired consent reactivated'; exception when invalid_parameter_value then null; end;
  perform public.set_my_publication_attribution_v1(replacement,true,true);
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  delete from public.study_memberships where study_id=s and user_id=b;
  update public.studies set lifecycle='archived' where id=s;
  if jsonb_array_length(public.get_public_research_contributions_v1(handle))<>1 then raise exception 'Archival or removal erased approved recognition'; end if;
  begin perform public.submit_study_publication_v1(s,null,'Archived submission','other','',null,true); raise exception 'Archived submission accepted'; exception when invalid_parameter_value then null; end;
  execute 'reset role'; perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true); execute 'set local role authenticated';
  begin perform public.get_study_publication_workspace_v1(s); raise exception 'Former member retained private access'; exception when insufficient_privilege then null; end;
  perform public.set_my_publication_attribution_v1(replacement,false,false);
  if public.get_public_research_contributions_v1(handle) is distinct from '[]'::jsonb then raise exception 'Former member could not withdraw'; end if;
  perform public.set_my_publication_attribution_v1(replacement,true,true);
  execute 'reset role'; perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true); execute 'set local role authenticated';
  perform public.decide_study_publication_v1(s,replacement,'revoke',null,'[]',false);
  if public.get_public_research_project_v1(slug)->'publications' is distinct from '[]'::jsonb or public.get_public_research_contributions_v1(handle) is distinct from '[]'::jsonb then raise exception 'Revocation failed or old version resurfaced'; end if;
  perform public.save_study_public_project_v1(s,slug,'Public project','Public summary','https://example.org/project',false,true);
  if public.get_public_research_project_v1(slug) is not null then raise exception 'Archived project could not be hidden'; end if;
  execute 'reset role';
  if not exists(select 1 from blindstats_portfolio.disclosure_events where study_id=s and action='approved') or not exists(select 1 from blindstats_portfolio.disclosure_events where study_id=s and action='attribution_changed') or not exists(select 1 from blindstats_portfolio.disclosure_events where study_id=s and action='revoke') then raise exception 'Disclosure audit incomplete'; end if;
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V51 PROJECT PUBLICATIONS SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
