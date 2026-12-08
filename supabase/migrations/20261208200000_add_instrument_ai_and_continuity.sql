-- v50 final feature slice: bounded response continuity and optional AI.
-- No existing migration or scientific data is modified.
begin;
create table blindstats_collection.continuity_usage (
 sponsor_id uuid primary key,
 used_bytes bigint not null check(used_bytes between 0 and 10485760)
);
alter table blindstats_collection.continuity_usage enable row level security;
revoke all on blindstats_collection.continuity_usage from public,anon,authenticated,service_role;
-- Only an already-authorized, scheduled response can use the one-time reserve.
-- All response bytes still count toward the ordinary sponsor-wide allowance.
-- The reserve is cumulative (not replenished on plan changes or archiving).
create function blindstats_collection.charge_response(p_study uuid,p_payload jsonb) returns void
language plpgsql volatile set search_path='' as $$
declare sponsor uuid; cap bigint; used bigint; cost bigint; extra bigint; reserve_used bigint;
begin
 select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=p_study;
 perform blindstats_membership.lock_account(sponsor);
 select byte_limit into cap from blindstats_collection.limits where plan_code=(blindstats_membership.effective_plan(sponsor)).code;
 if cap is null then raise exception 'Collection allowance unavailable.'; end if;
 select coalesce(sum(u.charged_bytes),0) into used from blindstats_membership.study_sponsorships sp join blindstats_collection.usage u on u.study_id=sp.study_id where sp.sponsor_id=sponsor;
 cost:=1024+octet_length(p_payload::text);
 extra:=greatest(0,cost-greatest(0,cap-used));
 if extra>0 then
  select coalesce((select used_bytes from blindstats_collection.continuity_usage where sponsor_id=sponsor),0) into reserve_used;
  if reserve_used+extra>10485760 then raise exception using errcode='BS001',message='Collection continuity reserve exhausted. Existing records remain readable.'; end if;
  insert into blindstats_collection.continuity_usage values(sponsor,extra)
  on conflict(sponsor_id) do update set used_bytes=blindstats_collection.continuity_usage.used_bytes+excluded.used_bytes;
 end if;
 insert into blindstats_collection.usage values(p_study,cost)
 on conflict(study_id) do update set charged_bytes=blindstats_collection.usage.charged_bytes+excluded.charged_bytes;
end; $$;
revoke all on function blindstats_collection.charge_response(uuid,jsonb) from public,anon,authenticated,service_role;
create or replace function public.collection_record_v1(p_study_id uuid,p_task_id uuid,p_expected_revision integer,p_answers jsonb,p_reason text default null) returns integer
language plpgsql security definer set search_path='' as $$
declare d jsonb; latest integer;
begin
 perform blindstats_collection.assert_task_access(p_study_id,p_task_id,true);
 if p_expected_revision is null or p_expected_revision<0 then raise exception 'Invalid response revision.'; end if;
 select v.definition into d from blindstats_collection.tasks t join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version) where t.study_id=p_study_id and t.id=p_task_id;
 if not found then raise exception 'Collection task not found.'; end if;
 perform blindstats_collection.validate_answers(d,p_answers);
 if (p_expected_revision=0 and p_reason is not null) or (p_expected_revision>0 and (p_reason is null or char_length(btrim(p_reason)) not between 1 and 500)) then raise exception 'Corrections require a reason; initial entries must not include one.'; end if;
 select coalesce(max(revision),0) into latest from blindstats_collection.responses where study_id=p_study_id and task_id=p_task_id;
 if latest<>p_expected_revision then
  if latest=p_expected_revision+1 and exists(select 1 from blindstats_collection.responses where study_id=p_study_id and task_id=p_task_id and revision=latest and answers=p_answers and reason is not distinct from p_reason and entry_actor_id=auth.uid()) then return latest; end if;
  raise exception 'Response changed; reload before recording.';
 end if;
 perform blindstats_collection.charge_response(p_study_id,jsonb_build_array(p_answers,p_reason));
 insert into blindstats_collection.responses(study_id,task_id,revision,answers,reason,entry_actor_id,entry_mode) values(p_study_id,p_task_id,latest+1,p_answers,p_reason,auth.uid(),'study_personnel');
 return latest+1;
end; $$;
create or replace function public.get_my_collection_usage_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare cap bigint; used bigint;
begin
 if auth.uid() is null or not exists(select 1 from blindstats_membership.accounts where user_id=auth.uid()) then raise exception using errcode='42501',message='Membership account required.'; end if;
 select byte_limit into cap from blindstats_collection.limits where plan_code=(blindstats_membership.effective_plan(auth.uid())).code;
 if cap is null then raise exception 'Collection allowance unavailable.'; end if;
 select coalesce(sum(u.charged_bytes),0) into used from blindstats_membership.study_sponsorships sp join blindstats_collection.usage u on u.study_id=sp.study_id where sp.sponsor_id=auth.uid();
 return jsonb_build_object('usedBytes',used,'limitBytes',cap,'continuityUsedBytes',coalesce((select used_bytes from blindstats_collection.continuity_usage where sponsor_id=auth.uid()),0),'continuityLimitBytes',10485760);
end; $$;


-- Server-only AI ledger. No prompts, instrument text or provider output stored here.
-- Every call reserves a conservative full-context cost before dispatch. Integer USD
-- millionths avoid rounding drift. Uncertain requests retain the entire reservation.
create schema blindstats_ai;
revoke all on schema blindstats_ai from public,anon,authenticated,service_role;
create table blindstats_ai.settings (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 account_limit bigint not null default 1000000 check(account_limit between 0 and 1000000),
 platform_limit bigint not null default 10000000 check(platform_limit between 0 and 10000000),
 revision bigint not null default 0
);
insert into blindstats_ai.settings(singleton) values(true);
create table blindstats_ai.requests (
 id uuid primary key, actor_id uuid not null, study_id uuid not null,
 period date not null, reserved_micros bigint not null check(reserved_micros=350000),
 charged_micros bigint check(charged_micros between 0 and reserved_micros),
 input_tokens integer, output_tokens integer,
 created_at timestamptz not null default clock_timestamp(), settled_at timestamptz,
 check((settled_at is null and charged_micros is null and input_tokens is null and output_tokens is null) or
       (settled_at is not null and charged_micros is not null and input_tokens is not null and output_tokens is not null))
);
create index ai_requests_period_idx on blindstats_ai.requests(period,actor_id);
create index ai_requests_pending_idx on blindstats_ai.requests(actor_id) where settled_at is null;
alter table blindstats_ai.settings enable row level security;
alter table blindstats_ai.requests enable row level security;
revoke all on all tables in schema blindstats_ai from public,anon,authenticated,service_role;

create function public.collection_ai_reserve_v1(p_actor uuid,p_study uuid,p_request uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare cfg blindstats_ai.settings%rowtype; s public.studies%rowtype; n integer; month_start date; total bigint; personal bigint;
begin
 -- Explicit actor comes only from the server's verified auth session, not the client.
 if p_actor is null or p_request is null then raise exception using errcode='42501',message='AI access denied.'; end if;
 select * into s from public.studies where id=p_study for update;
 if not found or s.lifecycle<>'active' or s.file_protection<>'managed_at_rest_v1' then raise exception using errcode='42501',message='AI access denied.'; end if;
 perform 1 from public.study_capabilities where study_id=p_study and user_id=p_actor and capability in ('study.manage','membership.manage','capability.manage') order by capability for share;
 get diagnostics n=row_count;
 if n<>3 then raise exception using errcode='42501',message='AI access denied.'; end if;
 perform blindstats_membership.lock_account(p_actor);
 if (blindstats_membership.effective_plan(p_actor)).code is distinct from 'pro' then raise exception using errcode='42501',message='AI requires current Pro access.'; end if;
 -- Real write serializes all reservations and settlements globally, including
 -- stronger isolation levels. A serialization failure is never retried here.
 update blindstats_ai.settings set revision=revision+1 where singleton returning * into cfg;
 if not found or not cfg.enabled then raise exception using errcode='BS003',message='AI is disabled.'; end if;
 month_start:=date_trunc('month',clock_timestamp() at time zone 'UTC')::date;
 -- Outstanding reservations from earlier months also count until reconciled.
 select coalesce(sum(coalesce(charged_micros,reserved_micros)),0),coalesce(sum(coalesce(charged_micros,reserved_micros)) filter(where actor_id=p_actor),0)
 into total,personal from blindstats_ai.requests where period=month_start or settled_at is null;
 if total+350000>cfg.platform_limit or personal+350000>cfg.account_limit then raise exception using errcode='BS004',message='AI spending allowance reached.'; end if;
 insert into blindstats_ai.requests(id,actor_id,study_id,period,reserved_micros) values(p_request,p_actor,p_study,month_start,350000);
 return true;
end; $$;

create function public.collection_ai_settle_v1(p_request uuid,p_input integer,p_output integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare charge bigint; r blindstats_ai.requests%rowtype;
begin
 -- Bounds are the selected model's entire context and configured output cap.
 -- Conservative accounting: $0.30/M input, $1/M output, ignoring discounts.
 if p_input is null or p_output is null or p_input not between 1 and 1050000 or p_output not between 0 and 4096 then raise exception 'Unverifiable AI usage.'; end if;
 charge:=(p_input::bigint*3+9)/10+p_output;
 update blindstats_ai.settings set revision=revision+1 where singleton;
 select * into r from blindstats_ai.requests where id=p_request for update;
 if not found then raise exception 'Unknown AI reservation.'; end if;
 if r.settled_at is not null then
  if r.input_tokens=p_input and r.output_tokens=p_output then return true; end if;
  raise exception 'AI settlement already recorded.';
 end if;
 if charge>r.reserved_micros then raise exception 'AI charge exceeds reservation.'; end if;
 update blindstats_ai.requests set charged_micros=charge,input_tokens=p_input,output_tokens=p_output,settled_at=clock_timestamp() where id=p_request;
 return true;
end; $$;
revoke all on function public.collection_ai_reserve_v1(uuid,uuid,uuid),public.collection_ai_settle_v1(uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.collection_ai_reserve_v1(uuid,uuid,uuid),public.collection_ai_settle_v1(uuid,integer,integer) to service_role;
commit;
