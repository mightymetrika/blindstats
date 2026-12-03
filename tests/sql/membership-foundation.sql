-- Opt-in Development-only regression. Run as the DB operator, not a Data API
-- role. All synthetic fixtures and plan changes are in a subtransaction that
-- is deliberately rolled back even on success. No physical Storage writes.
do $test$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid();
  t1 uuid; t2 uuid; ev uuid:=gen_random_uuid();
  label text:='[INTEGRATION TEST] membership '||gen_random_uuid()::text;
  plan jsonb:='{"engineVersion":"blindstats.randomization.v1","armIds":["A","B"],"method":{"kind":"independent","ratio":[1,1]},"strata":[{"id":"all","capacity":1001}]}'::jsonb;
  sequences jsonb; original jsonb; cert jsonb; snapshot jsonb;
begin
  begin
    insert into auth.users(id,email,aud,role,raw_user_meta_data) values
      (a,a::text||'@example.invalid','authenticated','authenticated','{}'),
      (b,b::text||'@example.invalid','authenticated','authenticated','{}'),
      (c,c::text||'@example.invalid','authenticated','authenticated','{}');
    if (select count(*) from blindstats_membership.accounts where user_id in (a,b,c) and plan_code='free')<>3 then
      raise exception 'New accounts must default to Free'; end if;
    if exists(select 1 from public.studies s left join blindstats_membership.study_sponsorships sp on sp.study_id=s.id where sp.study_id is null) then
      raise exception 'Existing Study sponsorship backfill incomplete'; end if;
    if exists(select 1 from auth.users u left join blindstats_membership.accounts m on m.user_id=u.id where m.user_id is null) then
      raise exception 'Existing account backfill incomplete'; end if;
    if has_schema_privilege('authenticated','blindstats_membership','USAGE') or has_schema_privilege('anon','blindstats_membership','USAGE')
      or has_schema_privilege('service_role','blindstats_membership','USAGE') or has_function_privilege('anon','public.get_my_membership_v1()','EXECUTE') then
      raise exception 'Private membership schema or RPC permissions too broad'; end if;

    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    snapshot:=public.get_my_membership_v1();
    if snapshot->>'planCode' is distinct from 'free' or snapshot#>>'{limits,activeStudies}' is distinct from '3' then
      raise exception 'Free account summary mismatch'; end if;
    begin
      insert into public.studies(name) values(label||' bulk1'),(label||' bulk2'),(label||' bulk3'),(label||' bulk4');
      raise exception 'Bulk insert exceeded quota';
    exception when sqlstate 'BS001' then null; end;
    if (select count(*) from public.studies where name like label||'%')<>0 then raise exception 'Bulk rollback incomplete'; end if;
    insert into public.studies(name) values(label||' one'),(label||' two'),(label||' three');
    select id into s1 from public.studies where name=label||' one';
    select id into s2 from public.studies where name=label||' two';
    select id into s3 from public.studies where name=label||' three';
    if public.get_my_membership_v1()#>>'{usage,activeStudies}' is distinct from '3' then raise exception 'Study usage mismatch'; end if;
    begin
      insert into public.studies(name) values(label||' blocked');
      raise exception 'Free Study limit bypassed';
    exception when sqlstate 'BS001' then null; end;
    update public.studies set lifecycle='archived' where id=s3;
    insert into public.studies(name) values(label||' four');
    select id into s4 from public.studies where name=label||' four';
    begin
      update public.studies set lifecycle='active' where id=s3;
      raise exception 'Restore bypassed quota';
    exception when sqlstate 'BS001' then null; end;
    update public.studies set lifecycle='archived' where id=s4;
    update public.studies set lifecycle='active' where id=s3;
    -- Study authorization is independent: B is a non-sponsoring custodian and
    -- randomization configurator; C is a distinct authorized analyst.
    insert into public.study_memberships(study_id,user_id) values(s1,b),(s1,c),(s2,b),(s2,c);
    insert into public.study_capabilities(study_id,user_id,capability)
      select sid,b,cap from unnest(array[s1,s2]) sid cross join unnest(array['blinding.create','blinding.configure','unblinding.authorize','randomization.configure','randomization.assign']) cap;
    insert into public.study_capabilities(study_id,user_id,capability)
      select sid,c,cap from unnest(array[s1,s2]) sid cross join unnest(array['analysis.lock','unblinding.request','unblinded.receive']) cap;
    execute 'reset role';

    -- Additional tiers are data, not hard-coded branches. Give A a tiny test
    -- allowance; neither the global Free nor Pro definition is modified.
    insert into blindstats_membership.plans values ('fixture_'||replace(a::text,'-',''),'Fixture',3,4194304,1000);
    update blindstats_membership.accounts set plan_code='fixture_'||replace(a::text,'-',''),entitled_until=clock_timestamp()+interval '1 day' where user_id=a;
    perform set_config('request.jwt.claim.sub',b::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    t1:=public.initiate_research_file(s1,null,c,'supporting',null,'fixture.txt',repeat('a',64),1,'managed_at_rest_v1');
    if public.initiate_research_file(s1,null,c,'supporting',null,'fixture.txt',repeat('a',64),1,'managed_at_rest_v1') is distinct from t1 then
      raise exception 'Existing reservation retry not idempotent'; end if;
    if public.get_my_membership_v1()#>>'{usage,reservedStorageBytes}' is distinct from '0' then raise exception 'Collaborator charged instead of sponsor'; end if;
    begin
      perform public.initiate_research_file(s2,null,c,'supporting',null,'fixture2.txt',repeat('b',64),1,'managed_at_rest_v1');
      raise exception 'Cross-Study reservation exceeded pooled allowance';
    exception when sqlstate 'BS001' then null; end;
    if not public.membership_reserved_research_upload_v1(s1::text||'/'||t1::text||'.bin') then raise exception 'Valid reservation denied'; end if;
    perform public.abandon_research_file(t1);
    if public.membership_reserved_research_upload_v1(s1::text||'/'||t1::text||'.bin') then raise exception 'Abandoned reservation upload allowed'; end if;
    t2:=public.initiate_research_file(s2,null,c,'supporting',null,'fixture2.txt',repeat('b',64),1,'managed_at_rest_v1');
    if public.check_randomization_capacity_v1(s1,w,plan) is distinct from false then raise exception 'Free capacity not enforced for collaborator'; end if;
    execute 'reset role';
    if (select reserved_bytes from blindstats_membership.storage_usage(a))<>4194304 then raise exception 'Sponsor reservation total mismatch'; end if;
    -- Exercise actual trusted activation RPC, not only the preflight.
    select jsonb_build_array(jsonb_build_object('stratumId','all','armIds',jsonb_agg(case when n%2=0 then 'B' else 'A' end order by n)))
      into sequences from generate_series(1,1001) n;
    execute 'set local role service_role';
    begin
      perform public.activate_randomization_v1(s1,b,w,plan,sequences,repeat('c',64));
      raise exception 'Trusted activation bypassed capacity';
    exception when sqlstate 'BS001' then null; end;
    execute 'reset role';
    update blindstats_membership.accounts set plan_code='pro',entitled_until=clock_timestamp()+interval '1 day' where user_id=a;
    execute 'set local role authenticated';
    if public.check_randomization_capacity_v1(s1,w,plan) is distinct from true then raise exception 'Pro sponsorship not inherited by authorized Free collaborator'; end if;
    execute 'reset role';
    execute 'set local role service_role';
    original:=public.activate_randomization_v1(s1,b,w,plan,sequences,repeat('c',64));
    execute 'reset role';
    update blindstats_membership.accounts set entitled_until=clock_timestamp()-interval '1 second' where user_id=a;
    execute 'set local role authenticated';
    if public.check_randomization_capacity_v1(s1,w,plan) is distinct from true then raise exception 'Existing activation retry blocked on expiry'; end if;
    if public.check_randomization_capacity_v1(s1,w,jsonb_set(plan,'{strata,0,capacity}','1002')) is distinct from false then raise exception 'Changed plan bypassed expired capacity using existing ID'; end if;
    if public.check_randomization_capacity_v1(s2,w2,plan) is distinct from false then raise exception 'Expired Pro capacity still effective'; end if;
    if not public.membership_reserved_research_upload_v1(s2::text||'/'||t2::text||'.bin') then raise exception 'Existing reservation blocked on expiry'; end if;
    cert:=public.assign_randomization_v1(w,ev,'[{"unitId":"TEST-001","stratumId":"all"}]');
    if public.get_randomization_certificate_v1(w,ev,'assignment') is distinct from cert then raise exception 'Certificate retrieval blocked on expiry'; end if;
    execute 'reset role';
    execute 'set local role service_role';
    if public.activate_randomization_v1(s1,b,w,plan,sequences,repeat('d',64)) is distinct from original then raise exception 'Activation retry blocked on expiry'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if public.get_my_membership_v1()->>'planCode' is distinct from 'free' then raise exception 'Expired account did not fall back to Free'; end if;
    update public.studies set lifecycle='archived' where id=s2;
    if public.get_my_membership_v1()#>>'{usage,reservedStorageBytes}' is distinct from '4194304' then raise exception 'Archived Study incorrectly frees file storage'; end if;
    execute 'reset role';
    -- Paid membership cannot grant unrelated Study access.
    update blindstats_membership.accounts set plan_code='pro',entitled_until=clock_timestamp()+interval '1 day' where user_id=c;
    perform set_config('request.jwt.claim.sub',c::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if exists(select 1 from public.studies where id=s3) then raise exception 'Paid membership granted unauthorized Study access'; end if;
    begin
      perform public.check_randomization_capacity_v1(s1,w,plan);
      raise exception 'Paid membership granted configure permission';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    -- Explicitly remove sponsorship in this fixture, not Study provenance.
    update blindstats_membership.study_sponsorships set sponsor_id=null where study_id=s1;
    perform set_config('request.jwt.claim.sub',b::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if public.get_randomization_certificate_v1(w,ev,'assignment') is distinct from cert then raise exception 'Orphan sponsorship blocked existing certificate'; end if;
    begin
      perform public.initiate_research_file(s1,null,c,'supporting',null,'fixture3.txt',repeat('e',64),1,'managed_at_rest_v1');
      raise exception 'Orphan sponsorship allowed new resource';
    exception when sqlstate 'BS002' then null; end;
    execute 'reset role';
    raise exception using errcode='BS999',message='Rollback successful synthetic membership fixtures';
  exception when sqlstate 'BS999' then
    raise notice 'V49 MEMBERSHIP SQL REGRESSION PASSED (all fixtures rolled back)';
  end;
end;
$test$;
