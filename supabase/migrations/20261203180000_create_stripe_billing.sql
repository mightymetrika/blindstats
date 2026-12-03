-- v49 Implementation 02: private billing state, fenced reconciliation, service-only writes.
begin;
create table blindstats_membership.billing_customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references blindstats_membership.accounts(user_id) on delete set null,
  stripe_account text not null check(stripe_account ~ '^acct_[A-Za-z0-9]+$'),
  livemode boolean not null,
  customer_id text unique check(customer_id ~ '^cus_[A-Za-z0-9]+$'),
  customer_attempt uuid not null default gen_random_uuid(),
  customer_started_at timestamptz not null default clock_timestamp(),
  checkout_attempt uuid not null default gen_random_uuid(),
  checkout_started_at timestamptz,
  checkout_id text unique check(checkout_id ~ '^cs_(test|live)_[A-Za-z0-9]+$'),
  subscription_id text unique check(subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  subscription_status text not null default 'none' check(subscription_status in ('none','incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused')),
  price_id text,
  paid_until timestamptz,
  grace_until timestamptz,
  cancel_at timestamptz,
  review_required boolean not null default false,
  reconciled_at timestamptz,
  lease_token uuid,
  lease_until timestamptz,
  check ((lease_token is null) = (lease_until is null))
);
create table blindstats_membership.billing_events (
  stripe_account text not null,
  livemode boolean not null,
  event_id text not null check(event_id ~ '^evt_[A-Za-z0-9]+$'),
  event_type text not null,
  billing_customer_id uuid references blindstats_membership.billing_customers(id),
  disposition text not null check(disposition in ('reconciled','unmapped','review')),
  processed_at timestamptz not null default clock_timestamp(),
  primary key(stripe_account,livemode,event_id)
);

-- A lease spans the Stripe API read and local transaction. The fencing token
-- prevents an expired/replaced lease from committing a stale remote snapshot.
create function public.billing_begin_v1(p_account text,p_live boolean,p_user uuid,p_customer text,p_event text,p_type text,p_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b blindstats_membership.billing_customers;
begin
  if p_token is null or p_account is null or p_live is null or (p_user is null)=(p_customer is null) then raise exception 'Invalid billing context'; end if;
  if p_event is not null and exists(select 1 from blindstats_membership.billing_events where stripe_account=p_account and livemode=p_live and event_id=p_event) then
    return jsonb_build_object('result','duplicate');
  end if;
  if p_user is not null then
    insert into blindstats_membership.billing_customers(user_id,stripe_account,livemode) values(p_user,p_account,p_live) on conflict(user_id) do nothing;
    select * into b from blindstats_membership.billing_customers where user_id=p_user for update;
  else
    select * into b from blindstats_membership.billing_customers where customer_id=p_customer for update;
    if not found then
      if p_event is null then raise exception 'Unknown billing customer'; end if;
      insert into blindstats_membership.billing_events(stripe_account,livemode,event_id,event_type,disposition) values(p_account,p_live,p_event,p_type,'unmapped') on conflict do nothing;
      return jsonb_build_object('result','unmapped');
    end if;
  end if;
  if b.stripe_account<>p_account or b.livemode<>p_live then raise exception 'Billing environment mismatch'; end if;
  if p_event is not null and exists(select 1 from blindstats_membership.billing_events where stripe_account=p_account and livemode=p_live and event_id=p_event) then return jsonb_build_object('result','duplicate'); end if;
  if b.lease_until>clock_timestamp() then return jsonb_build_object('result','busy'); end if;
  update blindstats_membership.billing_customers set lease_token=p_token,lease_until=clock_timestamp()+interval '2 minutes' where id=b.id returning * into b;
  return to_jsonb(b)||jsonb_build_object('result','acquired');
end; $$;

create function public.billing_checkpoint_v1(p_id uuid,p_token uuid,p_action text,p_value text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b blindstats_membership.billing_customers;
begin
  select * into b from blindstats_membership.billing_customers where id=p_id and lease_token=p_token and lease_until>clock_timestamp() for update;
  if not found then raise exception 'Billing lease expired'; end if;
  if p_action='customer' and b.customer_id is null and p_value ~ '^cus_[A-Za-z0-9]+$' then
    update blindstats_membership.billing_customers set customer_id=p_value where id=p_id returning * into b;
  elsif p_action='start_checkout' and b.customer_id is not null and b.checkout_started_at is null and b.checkout_id is null then
    update blindstats_membership.billing_customers set checkout_started_at=clock_timestamp() where id=p_id returning * into b;
  elsif p_action='checkout' and b.checkout_started_at is not null and b.checkout_id is null and p_value ~ '^cs_(test|live)_[A-Za-z0-9]+$' then
    update blindstats_membership.billing_customers set checkout_id=p_value where id=p_id returning * into b;
  elsif p_action='rotate_checkout' and b.checkout_id is not null and b.checkout_id=p_value then
    update blindstats_membership.billing_customers set checkout_attempt=gen_random_uuid(),checkout_started_at=null,checkout_id=null where id=p_id returning * into b;
  else raise exception 'Invalid billing checkpoint'; end if;
  return to_jsonb(b)||jsonb_build_object('result','acquired');
end; $$;

create function public.billing_apply_v1(p_id uuid,p_token uuid,p_event text,p_type text,p_subscription text,p_status text,p_price text,p_paid_until timestamptz,p_cancel_at timestamptz,p_review boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b blindstats_membership.billing_customers; paid timestamptz; grace timestamptz; entitlement timestamptz;
begin
  select * into b from blindstats_membership.billing_customers where id=p_id and lease_token=p_token and lease_until>clock_timestamp() for update;
  if not found then raise exception 'Billing lease expired'; end if;
  if p_status not in ('none','incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused') or p_status is null or (p_status='none')<>(p_subscription is null) then raise exception 'Invalid subscription state'; end if;
  if p_paid_until is not null and (not isfinite(p_paid_until) or p_paid_until>clock_timestamp()+interval '40 days') then raise exception 'Invalid paid period'; end if;
  -- No new paid period without a verified paid invoice. Retain only the same
  -- subscription's previous verified paid period; no grace for initial failure.
  paid:=p_paid_until;
  if p_subscription=b.subscription_id and b.price_id=p_price then paid:=greatest(paid,b.paid_until); end if;
  if p_status='active' then entitlement:=paid;
  elsif p_status='past_due' and paid is not null then
    grace:=paid+interval '7 days'; entitlement:=grace;
  end if;
  if p_cancel_at is not null then entitlement:=least(entitlement,p_cancel_at); if paid is null or p_status not in ('active','past_due') then entitlement:=null; end if; end if;
  if b.user_id is not null then
    perform blindstats_membership.lock_account(b.user_id);
    update blindstats_membership.accounts set plan_code=case when entitlement>clock_timestamp() then 'pro' else 'free' end,
      entitled_until=case when entitlement>clock_timestamp() then entitlement else null end where user_id=b.user_id;
  end if;
  update blindstats_membership.billing_customers set subscription_id=p_subscription,subscription_status=p_status,price_id=p_price,
    paid_until=paid,grace_until=grace,cancel_at=p_cancel_at,review_required=review_required or coalesce(p_review,false),reconciled_at=clock_timestamp()
    where id=p_id;
  if p_event is not null then
    insert into blindstats_membership.billing_events(stripe_account,livemode,event_id,event_type,billing_customer_id,disposition)
      values(b.stripe_account,b.livemode,p_event,p_type,p_id,case when p_review then 'review' else 'reconciled' end);
  end if;
  return jsonb_build_object('entitledUntil',entitlement);
end; $$;

create function public.billing_release_v1(p_id uuid,p_token uuid) returns void
language sql security definer set search_path='' as $$
  update blindstats_membership.billing_customers set lease_token=null,lease_until=null where id=p_id and lease_token=p_token;
$$;

create function public.get_my_billing_v1() returns jsonb language sql security definer set search_path='' as $$
  select coalesce((select jsonb_build_object('status',subscription_status,'paidUntil',paid_until,'graceUntil',grace_until,'cancelAt',cancel_at,'reviewRequired',review_required,'hasCustomer',customer_id is not null) from blindstats_membership.billing_customers where user_id=auth.uid()),jsonb_build_object('status','none','hasCustomer',false));
$$;
revoke all on blindstats_membership.billing_customers,blindstats_membership.billing_events from public,anon,authenticated,service_role;
revoke all on function public.billing_begin_v1(text,boolean,uuid,text,text,text,uuid),public.billing_checkpoint_v1(uuid,uuid,text,text),public.billing_apply_v1(uuid,uuid,text,text,text,text,text,timestamptz,timestamptz,boolean),public.billing_release_v1(uuid,uuid),public.get_my_billing_v1() from public,anon,authenticated,service_role;
grant execute on function public.billing_begin_v1(text,boolean,uuid,text,text,text,uuid),public.billing_checkpoint_v1(uuid,uuid,text,text),public.billing_apply_v1(uuid,uuid,text,text,text,text,text,timestamptz,timestamptz,boolean),public.billing_release_v1(uuid,uuid) to service_role;
grant execute on function public.get_my_billing_v1() to authenticated;
commit;
