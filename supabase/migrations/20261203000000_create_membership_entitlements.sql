-- v49 implementation 01: membership, sponsorship and quota foundation.
-- No subscription, research permissions, existing objects or audit records are changed.
begin;

-- Accounting relies on the already-enforced private bucket cap. Fail closed
-- on environment drift rather than silently assuming that cap is in place.
do $$ begin
  if not exists(select 1 from storage.buckets where id='blindstats-research-v1'
    and public=false and file_size_limit=4194304) then
    raise exception 'Expected private research bucket with existing 4 MiB cap.';
  end if;
end; $$;

create schema blindstats_membership;
revoke all on schema blindstats_membership from public, anon, authenticated, service_role;

create table blindstats_membership.plans (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{0,62}$'),
  label text not null check (btrim(label) <> ''),
  active_studies_limit integer not null check (active_studies_limit >= 0),
  research_storage_bytes_limit bigint not null check (research_storage_bytes_limit >= 0),
  randomization_capacity_limit integer not null check (randomization_capacity_limit between 0 and 100000)
);
insert into blindstats_membership.plans values
  ('free','Free',3,104857600,1000),
  ('pro','Pro',20,1073741824,10000);

-- Paid access is time-bounded. Billing reconciliation (next slice) will be
-- the only application writer. Entitled-until includes any approved grace.
create table blindstats_membership.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_code text not null default 'free' references blindstats_membership.plans(code),
  entitled_until timestamptz,
  quota_revision bigint not null default 0,
  check ((plan_code='free' and entitled_until is null) or
    (plan_code<>'free' and entitled_until is not null and isfinite(entitled_until)))
);
create table blindstats_membership.study_sponsorships (
  study_id uuid primary key references public.studies(id) on delete cascade,
  sponsor_id uuid references blindstats_membership.accounts(user_id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp()
);
create index study_sponsorships_sponsor_idx on blindstats_membership.study_sponsorships(sponsor_id);

insert into blindstats_membership.accounts(user_id) select id from auth.users;
insert into blindstats_membership.study_sponsorships(study_id,sponsor_id)
  select id,created_by from public.studies;

create function blindstats_membership.bootstrap_account() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into blindstats_membership.accounts(user_id) values(new.id) on conflict do nothing;
  return new;
end; $$;
create trigger on_auth_user_membership_created after insert on auth.users
  for each row execute function blindstats_membership.bootstrap_account();

-- A real write serializes quota consumption across ALL the sponsor's Studies,
-- and avoids stale-snapshot overspending under stronger isolation levels.
-- Future billing writers must update this same account row transactionally.
create function blindstats_membership.lock_account(p_user uuid) returns void
language plpgsql set search_path='' as $$
begin
  update blindstats_membership.accounts set quota_revision=quota_revision+1 where user_id=p_user;
  if not found then
    raise exception using errcode='BS002',message='This Study has no sponsoring account. Contact support before adding resources.';
  end if;
end; $$;

create function blindstats_membership.effective_plan(p_user uuid)
returns blindstats_membership.plans language sql volatile set search_path='' as $$
  select p.* from blindstats_membership.accounts a
  join blindstats_membership.plans p on p.code=case when a.entitled_until>clock_timestamp() then a.plan_code else 'free' end
  where a.user_id=p_user;
$$;

create function blindstats_membership.active_studies(p_user uuid) returns bigint
language sql volatile set search_path='' as $$
  select count(*) from blindstats_membership.study_sponsorships sp
  join public.studies s on s.id=sp.study_id where sp.sponsor_id=p_user and s.lifecycle='active';
$$;

-- A pending path may receive up to the existing bucket's 4 MiB maximum,
-- regardless of client-declared size. Reserve that maximum until completion
-- verifies the actual object size. All recipient copies and archived Studies
-- count. Abandoned paths with no object can release capacity because the
-- additional Storage policy below serializes object registration with abandon.
-- Abandoned stored objects retain their reservation until removed. Audited
-- cleanup of terminal pending objects also releases their reservation.
create function blindstats_membership.storage_usage(p_user uuid)
returns table(ready_bytes bigint,reserved_bytes bigint)
language sql volatile set search_path='' as $$
  select coalesce(sum(case when t.state='ready' then t.ciphertext_byte_length else 0 end),0)::bigint,
    coalesce(sum(case when t.state='pending' and (
      exists(select 1 from storage.objects o where o.bucket_id='blindstats-research-v1' and o.name=t.storage_path)
      or (t.abandoned_at is null and not exists(
        select 1 from public.research_storage_cleanup_attempts a where a.bucket_id='blindstats-research-v1'
          and a.transfer_id=t.id and a.confirmed_at is not null))
    ) then 4194304 else 0 end),0)::bigint
  from blindstats_membership.study_sponsorships sp
  join public.research_transfers t on t.study_id=sp.study_id where sp.sponsor_id=p_user;
$$;

create function blindstats_membership.assert_study_slot(p_sponsor uuid) returns void
language plpgsql set search_path='' as $$
declare p blindstats_membership.plans;
begin
  perform blindstats_membership.lock_account(p_sponsor);
  p:=blindstats_membership.effective_plan(p_sponsor);
  if blindstats_membership.active_studies(p_sponsor)>=p.active_studies_limit then
    raise exception using errcode='BS001',message='Active sponsored Study limit reached. Archive a Study when appropriate or increase your membership allowance.';
  end if;
end; $$;

create function blindstats_membership.guard_study_slot() returns trigger
language plpgsql security definer set search_path='' as $$
declare sponsor uuid;
begin
  if new.lifecycle<>'active' or old.lifecycle='active' then return new; end if;
  select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=old.id;
  perform blindstats_membership.assert_study_slot(sponsor);
  return new;
end; $$;
create trigger membership_study_slot before update of lifecycle on public.studies
  for each row execute function blindstats_membership.guard_study_slot();

create function blindstats_membership.bootstrap_sponsorship() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- The AFTER INSERT path counts sponsorships already created by earlier row
  -- triggers in a bulk insert; a BEFORE INSERT check alone would miss them.
  if new.lifecycle='active' then
    perform blindstats_membership.assert_study_slot(new.created_by);
  end if;
  insert into blindstats_membership.study_sponsorships(study_id,sponsor_id) values(new.id,new.created_by);
  return new;
end; $$;
create trigger on_study_sponsorship_created after insert on public.studies
  for each row execute function blindstats_membership.bootstrap_sponsorship();

-- All three transfer-initiation RPCs converge here, including the historical
-- legacy signatures. Existing idempotent retry paths do not insert a row.
create function blindstats_membership.reserve_research_upload() returns trigger
language plpgsql security definer set search_path='' as $$
declare sponsor uuid; p blindstats_membership.plans; used bigint;
begin
  select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=new.study_id;
  perform blindstats_membership.lock_account(sponsor);
  p:=blindstats_membership.effective_plan(sponsor);
  select ready_bytes+reserved_bytes into used from blindstats_membership.storage_usage(sponsor);
  if used+4194304>p.research_storage_bytes_limit then
    raise exception using errcode='BS001',message='The Study sponsor has insufficient hosted file storage allowance for a new upload.';
  end if;
  return new;
end; $$;
create trigger membership_research_reservation before insert on public.research_transfers
  for each row execute function blindstats_membership.reserve_research_upload();

-- Do not add a commercial check to an already reserved upload. Instead lock
-- its transfer row so an abandonment cannot release quota concurrently with
-- registration of its Storage metadata. This is ANDed with every existing
-- authorization/protection policy. Keep the existing 4 MiB private bucket cap.
create function public.membership_reserved_research_upload_v1(p_path text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare t public.research_transfers%rowtype;
begin
  select * into t from public.research_transfers where storage_path=p_path and sender_id=auth.uid() for update;
  if not found or t.state<>'pending' or t.abandoned_at is not null then return false; end if;
  return not exists(select 1 from public.research_storage_cleanup_attempts a where a.bucket_id='blindstats-research-v1'
    and a.transfer_id=t.id and a.confirmed_at is not null);
end; $$;
create policy membership_research_storage_reservation on storage.objects as restrictive
  for insert to authenticated with check (bucket_id<>'blindstats-research-v1' or public.membership_reserved_research_upload_v1(name));

-- Enforce capacity at the private workflow INSERT. The v48 activation RPC
-- validates the entire plan and sequence before this trigger; idempotent
-- activation retries return before insertion, so downgrades cannot block them.
create function blindstats_membership.guard_randomization_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
declare sponsor uuid; p blindstats_membership.plans; capacity bigint;
begin
  select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=new.study_id;
  perform blindstats_membership.lock_account(sponsor);
  p:=blindstats_membership.effective_plan(sponsor);
  select sum((value->>'capacity')::integer) into capacity from jsonb_array_elements(new.plan->'strata');
  if capacity is null or capacity>p.randomization_capacity_limit then
    raise exception using errcode='BS001',message='The Study sponsor membership does not cover this randomization plan capacity.';
  end if;
  return new;
end; $$;
create trigger membership_randomization_capacity before insert on blindstats_randomization.workflows
  for each row execute function blindstats_membership.guard_randomization_capacity();

-- Read-only preflight before sequence generation; the trigger above remains
-- authoritative under concurrent subscription changes. Only configurators may
-- inspect their Study's capacity eligibility; no sponsor identity is exposed.
create function public.check_randomization_capacity_v1(p_study_id uuid,p_workflow_id uuid,p_plan jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare sponsor uuid; p blindstats_membership.plans; capacity bigint;
begin
  if not blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.configure')
    or not exists(select 1 from public.studies where id=p_study_id and lifecycle='active') then
    raise exception using errcode='42501',message='Randomization activation not authorized.';
  end if;
  if jsonb_typeof(p_plan->'strata') is distinct from 'array' then raise exception 'Invalid plan capacity.'; end if;
  if jsonb_array_length(p_plan->'strata') not between 1 and 1000 then raise exception 'Invalid plan capacity.'; end if;
  select sum((value->>'capacity')::integer) into capacity from jsonb_array_elements(p_plan->'strata');
  if capacity is null or capacity not between 1 and 100000 then raise exception 'Invalid plan capacity.'; end if;
  -- Only an exact retry can bypass the new-plan capacity check. Otherwise a
  -- configurator could reuse an existing ID to force oversized sequence work.
  if exists(select 1 from blindstats_randomization.workflows where id=p_workflow_id and study_id=p_study_id and created_by=auth.uid() and plan=p_plan) then
    return true;
  end if;
  select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=p_study_id;
  if sponsor is null then raise exception using errcode='BS002',message='Study sponsorship required.'; end if;
  p:=blindstats_membership.effective_plan(sponsor);
  return capacity<=p.randomization_capacity_limit;
end; $$;

-- The future membership page reads this versioned, self-only contract.
create function public.get_my_membership_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare a blindstats_membership.accounts; p blindstats_membership.plans; u record;
begin
  select * into a from blindstats_membership.accounts where user_id=auth.uid();
  if not found then raise exception using errcode='42501',message='Membership account required.'; end if;
  p:=blindstats_membership.effective_plan(a.user_id);
  select * into u from blindstats_membership.storage_usage(a.user_id);
  return jsonb_build_object('planCode',p.code,'planLabel',p.label,
    'entitledUntil',case when p.code<>'free' then a.entitled_until else null end,
    'limits',jsonb_build_object('activeStudies',p.active_studies_limit,'storageBytes',p.research_storage_bytes_limit,'randomizationCapacity',p.randomization_capacity_limit),
    'usage',jsonb_build_object('activeStudies',blindstats_membership.active_studies(a.user_id),'readyStorageBytes',u.ready_bytes,'reservedStorageBytes',u.reserved_bytes));
end; $$;

-- Private schema, explicit deny by default; even the service role uses narrow
-- RPCs rather than direct Data API mutations. No paid assignment API in 01.
revoke all on all tables in schema blindstats_membership from public,anon,authenticated,service_role;
revoke all on all functions in schema blindstats_membership from public,anon,authenticated,service_role;
revoke all on function public.membership_reserved_research_upload_v1(text),public.check_randomization_capacity_v1(uuid,uuid,jsonb),public.get_my_membership_v1() from public,anon,authenticated,service_role;
grant execute on function public.membership_reserved_research_upload_v1(text),public.check_randomization_capacity_v1(uuid,uuid,jsonb),public.get_my_membership_v1() to authenticated;
commit;
