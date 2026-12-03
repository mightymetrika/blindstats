-- Rollback-only SQL fixture. Run on linked Development only.
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); token uuid:=gen_random_uuid(); next_token uuid:=gen_random_uuid();
  billing_id uuid; r jsonb; paid timestamptz:=clock_timestamp()+interval '20 days';
  acct text:='acct_fixture'; cust text:='cus_'||replace(gen_random_uuid()::text,'-','');
  e text:='evt_'||replace(gen_random_uuid()::text,'-','');
begin
  begin
    insert into auth.users(id,email,aud,role,raw_user_meta_data) values(u,u::text||'@example.invalid','authenticated','authenticated','{}'),(v,v::text||'@example.invalid','authenticated','authenticated','{}');
    if has_function_privilege('authenticated','public.billing_begin_v1(text,boolean,uuid,text,text,text,uuid)','EXECUTE') or
      has_function_privilege('anon','public.billing_apply_v1(uuid,uuid,text,text,text,text,text,timestamptz,timestamptz,boolean)','EXECUTE') or
      not has_function_privilege('service_role','public.billing_apply_v1(uuid,uuid,text,text,text,text,text,timestamptz,timestamptz,boolean)','EXECUTE') then raise exception 'Billing grants incorrect'; end if;
    r:=public.billing_begin_v1(acct,false,u,null,null,null,token); billing_id:=(r->>'id')::uuid;
    if r->>'result' is distinct from 'acquired' then raise exception 'Lease missing'; end if;
    r:=public.billing_checkpoint_v1(billing_id,token,'customer',cust);
    if r->>'customer_id' is distinct from cust then raise exception 'Customer binding failed'; end if;
    if public.billing_begin_v1(acct,false,null,cust,e,'invoice.paid',next_token)->>'result' is distinct from 'busy' then raise exception 'Concurrent event not fenced'; end if;
    perform public.billing_apply_v1(billing_id,token,e,'invoice.paid','sub_fixture','active','price_fixture',paid,null,false);
    if (select plan_code from blindstats_membership.accounts where user_id=u)<>'pro' then raise exception 'Paid grant missing'; end if;
    perform public.billing_release_v1(billing_id,token);
    if public.billing_begin_v1(acct,false,null,cust,e,'invoice.paid',next_token)->>'result' is distinct from 'duplicate' then raise exception 'Duplicate not recognized'; end if;
    r:=public.billing_begin_v1(acct,false,null,cust,null,null,next_token);
    begin
      perform public.billing_apply_v1(billing_id,token,null,null,'sub_fixture','canceled',null,null,null,false);
      raise exception using errcode='BS998',message='Stale fence accepted';
    exception when sqlstate 'P0001' then null; end;
    perform public.billing_apply_v1(billing_id,next_token,null,null,'sub_fixture','past_due','price_fixture',null,null,false);
    if (select entitled_until from blindstats_membership.accounts where user_id=u) is distinct from paid+interval '7 days' then raise exception 'Grace period incorrect'; end if;
    perform public.billing_apply_v1(billing_id,next_token,null,null,'sub_fixture','past_due','price_fixture',null,null,false);
    if (select entitled_until from blindstats_membership.accounts where user_id=u) is distinct from paid+interval '7 days' then raise exception 'Grace extended on retry'; end if;
    perform public.billing_apply_v1(billing_id,next_token,null,null,'sub_fixture','active','price_fixture',paid,paid,false);
    if (select entitled_until from blindstats_membership.accounts where user_id=u) is distinct from paid then raise exception 'Cancellation cutoff incorrect'; end if;
    perform public.billing_apply_v1(billing_id,next_token,null,null,'sub_fixture','canceled',null,null,null,false);
    if (select plan_code from blindstats_membership.accounts where user_id=u) is distinct from 'free' then raise exception 'Cancellation did not downgrade'; end if;
    perform public.billing_apply_v1(billing_id,next_token,null,null,'sub_fixture2','past_due','price_fixture',null,null,true);
    if (select plan_code from blindstats_membership.accounts where user_id=u) is distinct from 'free' then raise exception 'Initial unpaid subscription received grace'; end if;
    if not (select review_required from blindstats_membership.billing_customers where id=billing_id) then raise exception 'Risk review not retained'; end if;
    perform set_config('request.jwt.claim.sub',v::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if public.get_my_billing_v1()->>'status' is distinct from 'none' then raise exception 'Billing state disclosed across users'; end if;
    execute 'reset role';
    raise exception using errcode='BS999',message='Rollback synthetic billing fixtures';
  exception when sqlstate 'BS999' then raise notice 'V49 BILLING SQL REGRESSION PASSED (all fixtures rolled back)'; end;
end;
$test$;
