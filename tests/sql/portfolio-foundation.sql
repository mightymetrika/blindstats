-- Development operator only. All synthetic fixtures roll back, including on failure.
do $test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); item uuid; hidden uuid;
  handle text:='p'||substr(replace(a::text,'-',''),1,25); other_handle text:='p'||substr(replace(b::text,'-',''),1,25);
  got jsonb; owner_view jsonb; i integer; rpc text;
begin
 begin
  if has_schema_privilege('anon','blindstats_portfolio','USAGE') or has_schema_privilege('authenticated','blindstats_portfolio','USAGE') or has_schema_privilege('service_role','blindstats_portfolio','USAGE') then raise exception 'Private schema exposed'; end if;
  foreach rpc in array array['public.get_my_research_profile_v1()','public.save_my_research_profile_v1(text,text,text,text,text,text,text,text,text,boolean)','public.save_my_portfolio_item_v1(uuid,text,text,text,text,boolean)','public.delete_my_portfolio_item_v1(uuid)'] loop
    if has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE') or not has_function_privilege('authenticated',rpc,'EXECUTE') then raise exception 'Invalid private RPC privileges: %',rpc; end if;
  end loop;
  if not has_function_privilege('anon','public.get_public_research_profile_v1(text)','EXECUTE') or not has_function_privilege('authenticated','public.get_public_research_profile_v1(text)','EXECUTE') then raise exception 'Public read grant missing'; end if;
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values(a,a::text||'@example.invalid','authenticated','authenticated','{"display_name":"Private A"}'),(b,b::text||'@example.invalid','authenticated','authenticated','{"display_name":"Private B"}');
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  got:=public.get_my_research_profile_v1();
  if got->>'display_name' is distinct from 'Private A' or got->>'public_name' is distinct from '' or got->>'is_public' is distinct from 'false' or got->'items' is distinct from '[]'::jsonb then raise exception 'Default profile not private'; end if;
  hidden:=public.save_my_portfolio_item_v1(null,'Hidden item','other','Private content',null,false);
  perform public.save_my_research_profile_v1('Private A',upper(handle),'Public A','Researcher','Institute','Biography','https://example.org','https://orcid.org/0000-0002-1825-0097','https://github.com/alex',false);
  if public.get_public_research_profile_v1(handle) is not null then raise exception 'Private profile exposed'; end if;
  item:=public.save_my_portfolio_item_v1(null,'Public item','software','Description','https://example.org/work',true);
  perform public.save_my_research_profile_v1('Private A',handle,'Public A','Researcher','Institute','Biography','https://example.org',null,null,true);
  owner_view:=public.get_public_research_profile_v1(handle);
  if owner_view is null or owner_view->>'public_name' is distinct from 'Public A' or owner_view->'items' is distinct from jsonb_build_array(jsonb_build_object('title','Public item','category','software','description','Description','external_url','https://example.org/work')) then raise exception 'Public projection incorrect'; end if;
  if (select array_agg(key order by key) from jsonb_object_keys(owner_view) key) is distinct from array['affiliation','biography','github','headline','items','orcid','public_name','username','website']::text[] then raise exception 'Public field allowlist violated'; end if;
  if owner_view::text like '%Private A%' or owner_view::text like '%Hidden item%' or owner_view::text like '%'||a::text||'%' then raise exception 'Private data leaked'; end if;
  begin
    perform public.save_my_research_profile_v1('Private A',other_handle,'Public A','','','',null,null,null,true);
    raise exception using errcode='XX000',message='Username changed';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_my_portfolio_item_v1(null,'Unsafe','other','','javascript:alert(1)',true);
    raise exception using errcode='XX000',message='Unsafe link accepted';
  exception when check_violation then null; end;
  begin
    perform public.save_my_portfolio_item_v1(null,'Unsafe','other','','https://a.example@evil.org',true);
    raise exception using errcode='XX000',message='Credential link accepted';
  exception when check_violation then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true); perform set_config('request.jwt.claims','{"role":"anon"}',true);
  execute 'set local role anon';
  if public.get_public_research_profile_v1(upper(handle)) is distinct from owner_view then raise exception 'Anonymous projection differs'; end if;
  begin
    perform public.get_my_research_profile_v1();
    raise exception using errcode='XX000',message='Anonymous private read';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from blindstats_portfolio.research_profiles;
    raise exception using errcode='XX000',message='Anonymous direct table access';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',b::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if public.get_my_research_profile_v1()->>'display_name' is distinct from 'Private B' or public.get_my_research_profile_v1()->'items' is distinct from '[]'::jsonb then raise exception 'Cross-account private read'; end if;
  if public.get_public_research_profile_v1(handle) is distinct from owner_view then raise exception 'Other account projection differs'; end if;
  begin
    perform public.save_my_research_profile_v1('Private B',upper(handle),'Public B','','','',null,null,null,true);
    raise exception using errcode='XX000',message='Duplicate case-insensitive username accepted';
  exception when unique_violation then null; end;
  begin
    perform public.save_my_research_profile_v1('Private B',null,'Public B','','','',null,null,null,true);
    raise exception using errcode='XX000',message='Public profile without username accepted';
  exception when check_violation then null; end;
  perform public.save_my_research_profile_v1('Private B',other_handle,'Public B','','','',null,null,null,false);
  begin
    perform public.save_my_portfolio_item_v1(item,'Stolen','other','',null,true);
    raise exception using errcode='XX000',message='Cross-account update accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_my_portfolio_item_v1(item);
    raise exception using errcode='XX000',message='Cross-account delete accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from blindstats_portfolio.personal_items;
    raise exception using errcode='XX000',message='Authenticated direct table access';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',a::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  perform public.save_my_portfolio_item_v1(item,'Public item','software','Description','https://example.org/work',false);
  if public.get_public_research_profile_v1(handle)->'items' is distinct from '[]'::jsonb then raise exception 'Hidden item still published'; end if;
  perform public.save_my_portfolio_item_v1(item,'Public item','software','Description','https://example.org/work',true);
  perform public.save_my_research_profile_v1('Private A',handle,'Public A','','','',null,null,null,false);
  if public.get_public_research_profile_v1(handle) is not null then raise exception 'Visibility withdrawal failed'; end if;
  perform public.save_my_research_profile_v1('Private A',handle,'Public A','','','',null,null,null,true);
  perform public.delete_my_portfolio_item_v1(item);
  if public.get_public_research_profile_v1(handle)->'items' is distinct from '[]'::jsonb then raise exception 'Deleted item still published'; end if;
  for i in 1..49 loop
    perform public.save_my_portfolio_item_v1(null,'Synthetic '||i,'other','',null,false);
  end loop;
  begin
    perform public.save_my_portfolio_item_v1(null,'Excess','other','',null,false);
    raise exception using errcode='XX000',message='Portfolio cap bypassed';
  exception when invalid_parameter_value then null; end;
  execute 'reset role';
  raise exception using errcode='BS999',message='rollback synthetic fixtures';
 exception when sqlstate 'BS999' then
  raise notice 'V51 PROFILE AND PORTFOLIO SQL VALIDATION PASSED (fixtures rolled back)';
 end;
end; $test$;
