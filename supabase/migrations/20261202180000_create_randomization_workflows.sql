-- v48: private sequence storage and separate assignment/disclosure transactions.
begin;

alter table public.study_capabilities drop constraint study_capabilities_value_valid;
alter table public.study_capabilities add constraint study_capabilities_value_valid check (capability in (
 'study.manage','membership.manage','capability.manage','blinding.configure','blinding.create',
 'analysis.lock','unblinding.request','unblinding.authorize','unblinded.receive','audit.view',
 'randomization.configure','randomization.assign','randomization.release','randomization.reveal','randomization.review'));

create schema blindstats_randomization;
revoke all on schema blindstats_randomization from public, anon, authenticated, service_role;

create table blindstats_randomization.workflows (
 id uuid primary key,
 study_id uuid not null references public.studies(id) on delete restrict,
 created_by uuid not null,
 activated_at timestamptz not null default clock_timestamp(),
 plan jsonb not null,
 commitment_preimage text not null,
 commitment text not null check (commitment ~ '^[0-9a-f]{64}$')
);
create index randomization_workflows_study_idx on blindstats_randomization.workflows(study_id);
create table blindstats_randomization.positions (
 workflow_id uuid not null references blindstats_randomization.workflows(id),
 stratum_id text not null,
 position integer not null check(position > 0),
 arm_id text not null,
 primary key(workflow_id,stratum_id,position)
);
create table blindstats_randomization.assignments (
 id uuid primary key,
 workflow_id uuid not null references blindstats_randomization.workflows(id),
 actor_id uuid not null,
 assigned_at timestamptz not null,
 roster jsonb not null,
 certificate jsonb not null,
 unique(workflow_id,id)
);
create table blindstats_randomization.units (
 workflow_id uuid not null,
 unit_id text not null,
 assignment_id uuid not null,
 stratum_id text not null,
 position integer not null,
 primary key(workflow_id,unit_id),
 unique(workflow_id,stratum_id,position),
 foreign key(workflow_id,assignment_id) references blindstats_randomization.assignments(workflow_id,id),
 foreign key(workflow_id,stratum_id,position) references blindstats_randomization.positions(workflow_id,stratum_id,position)
);
create table blindstats_randomization.grants (
 id uuid primary key,
 workflow_id uuid not null references blindstats_randomization.workflows(id),
 actor_id uuid not null,
 recipient_id uuid not null,
 authorized_at timestamptz not null,
 unit_ids text[] not null,
 unique(workflow_id,id)
);
create table blindstats_randomization.revocations (
 grant_id uuid primary key references blindstats_randomization.grants(id),
 actor_id uuid not null,
 revoked_at timestamptz not null default clock_timestamp()
);
create table blindstats_randomization.revelations (
 id uuid primary key,
 workflow_id uuid not null,
 grant_id uuid not null,
 recipient_id uuid not null,
 revealed_at timestamptz not null,
 unit_ids text[] not null,
 certificate jsonb not null,
 foreign key(workflow_id,grant_id) references blindstats_randomization.grants(workflow_id,id)
);
create table blindstats_randomization.first_revelations (
 workflow_id uuid not null,
 unit_id text not null,
 recipient_id uuid not null,
 revelation_id uuid not null references blindstats_randomization.revelations(id),
 revealed_at timestamptz not null,
 primary key(workflow_id,unit_id,recipient_id),
 foreign key(workflow_id,unit_id) references blindstats_randomization.units(workflow_id,unit_id)
);
create index randomization_units_assignment_idx on blindstats_randomization.units(assignment_id);
create index randomization_grants_recipient_idx on blindstats_randomization.grants(workflow_id,recipient_id);
create index randomization_revelations_recipient_idx on blindstats_randomization.revelations(workflow_id,recipient_id);

-- No Data API access, including via service role table grants. SECURITY DEFINER
-- RPCs below are the only application interface. RLS is defense in depth.
revoke all on all tables in schema blindstats_randomization from public,anon,authenticated,service_role;
alter table blindstats_randomization.workflows enable row level security;
alter table blindstats_randomization.positions enable row level security;
alter table blindstats_randomization.assignments enable row level security;
alter table blindstats_randomization.units enable row level security;
alter table blindstats_randomization.grants enable row level security;
alter table blindstats_randomization.revocations enable row level security;
alter table blindstats_randomization.revelations enable row level security;
alter table blindstats_randomization.first_revelations enable row level security;

create function blindstats_randomization.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Randomization records are immutable.'; end; $$;
-- All state is append-only; revocation is a new event, not an update.
do $$ declare t text; begin
 foreach t in array array['workflows','positions','assignments','units','grants','revocations','revelations','first_revelations'] loop
 execute format('create trigger immutable_record before update or delete on blindstats_randomization.%I for each row execute function blindstats_randomization.immutable()',t);
 end loop;
end; $$;

create function blindstats_randomization.allowed(p_study uuid,p_actor uuid,p_cap text) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=p_actor and c.capability=p_cap)
 and (p_cap<>'randomization.reveal' or not exists(select 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=p_actor and c.capability='analysis.lock') or exists(select 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=p_actor and c.capability='blinding.configure'));
$$;
-- All mutations for a workflow serialize on the same row. Permission is checked
-- after acquiring the lock. Archived studies cannot create new events.
create function blindstats_randomization.lock_workflow(p_workflow uuid,p_cap text,p_active boolean default true)
returns blindstats_randomization.workflows language plpgsql set search_path='' as $$
declare w blindstats_randomization.workflows%rowtype;
begin
 select * into w from blindstats_randomization.workflows where id=p_workflow for update;
 if not found or not blindstats_randomization.allowed(w.study_id,auth.uid(),p_cap) then
  raise exception using errcode='42501',message='Randomization workflow not found or access denied.';
 end if;
 if p_active and not exists(select 1 from public.studies s where s.id=w.study_id and s.lifecycle='active') then
  raise exception 'Study is archived.';
 end if;
 return w;
end; $$;

-- Give managers explicit control of randomization capabilities, without silently
-- changing existing memberships. New UI will offer the existing capability manager
-- an explicit setup action. Refuse the legacy destructive analyst role replacement
-- when the target has randomization capabilities or has learned an allocation.
create function blindstats_randomization.guard_analyst_capability() returns trigger language plpgsql set search_path='' as $$
begin
 if new.capability like 'randomization.%' then new.created_at:=clock_timestamp(); end if;
 if new.capability='randomization.reveal' and exists(select 1 from public.study_capabilities c where c.study_id=new.study_id and c.user_id=new.user_id and c.capability='analysis.lock')
 and not exists(select 1 from public.study_capabilities c where c.study_id=new.study_id and c.user_id=new.user_id and c.capability='blinding.configure') then
  raise exception 'A blinded analyst cannot receive randomization revelation capability in v48.';
 end if;
 if new.capability='analysis.lock' and not exists(select 1 from public.study_capabilities c where c.study_id=new.study_id and c.user_id=new.user_id and c.capability='blinding.configure') and (
 exists(select 1 from public.study_capabilities c where c.study_id=new.study_id and c.user_id=new.user_id and c.capability='randomization.reveal') or
 exists(select 1 from blindstats_randomization.revelations r join blindstats_randomization.workflows w on w.id=r.workflow_id where w.study_id=new.study_id and r.recipient_id=new.user_id)) then
  raise exception 'Account has randomization disclosure access or history; cannot assign blinded analyst access.';
 end if;
 return new;
end; $$;
create trigger guard_randomization_analyst before insert on public.study_capabilities for each row execute function blindstats_randomization.guard_analyst_capability();
-- The trigger needs private-schema read access for ordinary capability INSERTs.
alter function blindstats_randomization.guard_analyst_capability() security definer;

create or replace function public.assign_blinded_analyst_by_email(
  p_study_id uuid,
  p_email text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_target_user_id uuid;
  v_normalized_email text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception using
      errcode = '42501',
      message = 'Authentication required.';
  end if;

  if not public.has_study_capability(p_study_id, 'membership.manage')
    or not public.has_study_capability(p_study_id, 'capability.manage')
  then
    raise exception using
      errcode = '42501',
      message = 'You are not authorized to assign a blinded analyst.';
  end if;

  if not public.has_study_capability(p_study_id, 'blinding.configure')
    or not public.has_study_capability(p_study_id, 'blinding.create')
    or not public.has_study_capability(p_study_id, 'unblinding.authorize')
  then
    raise exception
      'The assigning account does not have the custodian capabilities required for two-party analyst blinding.';
  end if;

  v_normalized_email := lower(btrim(coalesce(p_email, '')));

  if v_normalized_email = ''
    or char_length(v_normalized_email) > 320
  then
    raise exception 'A valid account email is required.';
  end if;

  select account.id
  into v_target_user_id
  from auth.users as account
  where lower(account.email) = v_normalized_email
  limit 1;

  if not found then
    raise exception
      'No existing blindstats account was found for that email. The person must create an account first.';
  end if;

  if v_target_user_id = v_user_id then
    raise exception
      'The blinded analyst must use a different authenticated account.';
  end if;

  -- Preserve the existing exact analyst-role semantics. Do not silently strip
  -- unrelated randomization responsibilities or pretend prior disclosure is reversible.
  perform 1 from public.studies where id=p_study_id for update;
  perform 1 from blindstats_randomization.workflows where study_id=p_study_id for update;
  if exists (select 1 from public.study_capabilities c where c.study_id=p_study_id
      and c.user_id=v_target_user_id and c.capability like 'randomization.%')
    or exists (select 1 from blindstats_randomization.revelations r
      join blindstats_randomization.workflows w on w.id=r.workflow_id
      where w.study_id=p_study_id and r.recipient_id=v_target_user_id) then
    raise exception 'Resolve randomization responsibilities or prior allocation disclosure before assigning a blinded analyst.';
  end if;

  insert into public.study_memberships (
    study_id,
    user_id,
    added_by
  )
  values (
    p_study_id,
    v_target_user_id,
    v_user_id
  )
  on conflict (study_id, user_id) do nothing;

  -- The analyst role is intentionally narrow and exact for this first
  -- two-party workflow. Existing Study capabilities for the selected account
  -- are replaced by the three analyst-side capabilities.
  delete from public.study_capabilities
  where study_id = p_study_id
    and user_id = v_target_user_id;

  insert into public.study_capabilities (
    study_id,
    user_id,
    capability,
    granted_by
  )
  select
    p_study_id,
    v_target_user_id,
    capability,
    v_user_id
  from unnest(
    array[
      'analysis.lock',
      'unblinding.request',
      'unblinded.receive'
    ]::text[]
  ) as capability;

  -- The assigning user becomes the custodian side of the two-party split.
  -- They keep Study management, blinding creation/configuration, and
  -- unblinding authorization, but cannot perform the analyst-side workflow.
  delete from public.study_capabilities
  where study_id = p_study_id
    and user_id = v_user_id
    and capability in (
      'analysis.lock',
      'unblinding.request',
      'unblinded.receive'
    );

  return v_target_user_id;
end;
$$;

-- Service-only activation. The application obtains the actor from verified auth
-- claims and generates the plan and sequence itself; no research caller can submit
-- its own sequence. The database checks membership again in this transaction.
create function public.activate_randomization_v1(p_study_id uuid,p_actor_id uuid,p_workflow_id uuid,p_plan jsonb,p_sequences jsonb,p_salt text)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; s jsonb; seq jsonb; preimage text; digest text; total integer:=0; cap integer;
begin
 perform 1 from public.studies where id=p_study_id and lifecycle='active' for update;
 if not found or not blindstats_randomization.allowed(p_study_id,p_actor_id,'randomization.configure') then
  raise exception using errcode='42501',message='Randomization activation not authorized.';
 end if;
 select * into w from blindstats_randomization.workflows where id=p_workflow_id;
 if found then
  if w.study_id<>p_study_id or w.created_by<>p_actor_id or w.plan is distinct from p_plan then raise exception 'Activation request conflict.'; end if;
  return jsonb_build_object('workflowId',w.id,'activatedAt',w.activated_at,'commitment',w.commitment,'planVersion',1);
 end if;
 if exists(select 1 from blindstats_randomization.workflows where study_id=p_study_id) then raise exception 'Study already has an activated randomization workflow.'; end if;
 if p_workflow_id is null or p_salt is null or p_salt !~ '^[0-9a-f]{64}$' or p_plan->>'engineVersion' is distinct from 'blindstats.randomization.v1'
 or jsonb_typeof(p_plan->'armIds') is distinct from 'array' or jsonb_typeof(p_plan->'strata') is distinct from 'array' or jsonb_typeof(p_sequences) is distinct from 'array'
 or jsonb_array_length(p_plan->'strata') not between 1 and 1000 or jsonb_array_length(p_plan->'armIds') not between 2 and 32
 or jsonb_array_length(p_sequences)<>jsonb_array_length(p_plan->'strata') then raise exception 'Invalid activation payload.'; end if;
 for s in select value from jsonb_array_elements(p_plan->'strata') loop
  cap := (s->>'capacity')::integer;
  if cap is null or cap<1 or cap>100000 or s->>'id' is null then raise exception 'Invalid activation payload.'; end if;
  total:=total+cap;
  select value into seq from jsonb_array_elements(p_sequences) where value->>'stratumId'=s->>'id';
  if not found or jsonb_typeof(seq->'armIds') is distinct from 'array' or jsonb_array_length(seq->'armIds')<>cap
   or exists(select 1 from jsonb_array_elements(seq->'armIds') a(value) where not (p_plan->'armIds' @> jsonb_build_array(a.value))) then raise exception 'Invalid activation payload.'; end if;
 end loop;
 if total>100000 then raise exception 'Invalid activation payload.'; end if;
 preimage:=jsonb_build_array('blindstats.randomization.commitment.v1',p_workflow_id,p_study_id,p_salt,p_plan,p_sequences)::text;
 digest:=encode(sha256(convert_to(preimage,'UTF8')),'hex');
 insert into blindstats_randomization.workflows(id,study_id,created_by,plan,commitment_preimage,commitment)
 values(p_workflow_id,p_study_id,p_actor_id,p_plan,preimage,digest) returning * into w;
 insert into blindstats_randomization.positions(workflow_id,stratum_id,position,arm_id)
 select w.id,q.value->>'stratumId',a.ordinality::integer,a.value from jsonb_array_elements(p_sequences) q(value)
 cross join lateral jsonb_array_elements_text(q.value->'armIds') with ordinality a(value,ordinality);
 return jsonb_build_object('workflowId',w.id,'activatedAt',w.activated_at,'commitment',w.commitment,'planVersion',1);
end; $$;

create function blindstats_randomization.base_certificate(w blindstats_randomization.workflows,p_id uuid,p_kind text) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('schemaVersion','blindstats.randomization.certificate.v1','kind',p_kind,'eventId',p_id,'studyId',w.study_id,'workflowId',w.id,'planVersion',1,'engineVersion',w.plan->>'engineVersion','method',w.plan->'method'->>'kind','commitment',w.commitment);
$$;

-- Assignment consumes consecutive positions in roster order, not disclosure order.
-- Batch size cap is operational; use multiple calls for larger rosters.
create function public.assign_randomization_v1(p_workflow_id uuid,p_event_id uuid,p_roster jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; e blindstats_randomization.assignments%rowtype; item jsonb; sid text; uid text; pos integer; ts timestamptz; cert jsonb;
begin
 w:=blindstats_randomization.lock_workflow(p_workflow_id,'randomization.assign');
 select * into e from blindstats_randomization.assignments where id=p_event_id;
 if found then
  if e.workflow_id<>w.id or e.actor_id<>auth.uid() or e.roster is distinct from p_roster then raise exception 'Assignment request conflict.'; end if;
  return e.certificate;
 end if;
 if p_event_id is null or jsonb_typeof(p_roster) is distinct from 'array' or jsonb_array_length(p_roster) not between 1 and 1000 then raise exception 'Invalid assignment roster.'; end if;
 for item in select value from jsonb_array_elements(p_roster) loop
  if jsonb_typeof(item) is distinct from 'object' or (item - 'unitId' - 'stratumId') <> '{}'::jsonb or jsonb_typeof(item->'unitId') is distinct from 'string' or jsonb_typeof(item->'stratumId') is distinct from 'string' then raise exception 'Invalid assignment roster.'; end if;
  uid:=item->>'unitId'; sid:=item->>'stratumId';
  if char_length(uid) not between 1 and 128 or uid<>btrim(uid) or uid ~ '[[:cntrl:]]' or not exists(select 1 from jsonb_array_elements(w.plan->'strata') s where s->>'id'=sid) then raise exception 'Invalid unit or stratum identifier.'; end if;
 end loop;
 if (select count(distinct value->>'unitId') from jsonb_array_elements(p_roster))<>jsonb_array_length(p_roster) or exists(select 1 from jsonb_array_elements(p_roster) x join blindstats_randomization.units u on u.workflow_id=w.id and u.unit_id=x->>'unitId') then raise exception 'Duplicate or previously assigned unit.'; end if;
 ts:=clock_timestamp();
 cert:=blindstats_randomization.base_certificate(w,p_event_id,'assignment') || jsonb_build_object('assignedAt',ts,'assignedBy',auth.uid(),'units',p_roster);
 insert into blindstats_randomization.assignments values(p_event_id,w.id,auth.uid(),ts,p_roster,cert);
 for item in select value from jsonb_array_elements(p_roster) loop
  sid:=item->>'stratumId'; uid:=item->>'unitId';
  select coalesce(max(u.position),0)+1 into pos from blindstats_randomization.units u where u.workflow_id=w.id and u.stratum_id=sid;
  if not exists(select 1 from blindstats_randomization.positions p where p.workflow_id=w.id and p.stratum_id=sid and p.position=pos) then raise exception 'Randomization capacity exhausted.'; end if;
  insert into blindstats_randomization.units values(w.id,uid,p_event_id,sid,pos);
 end loop;
 return cert;
end; $$;

create function blindstats_randomization.valid_units(p_workflow uuid,p_units text[]) returns boolean language sql stable set search_path='' as $$
 select coalesce(cardinality(p_units) between 1 and 1000 and array_ndims(p_units)=1 and array_position(p_units,null) is null
 and (select count(distinct x) from unnest(p_units) x)=cardinality(p_units)
 and (select count(*) from blindstats_randomization.units u where u.workflow_id=p_workflow and u.unit_id=any(p_units))=cardinality(p_units),false);
$$;
create function public.authorize_randomization_disclosure_v1(p_workflow_id uuid,p_grant_id uuid,p_recipient_id uuid,p_unit_ids text[])
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; g blindstats_randomization.grants%rowtype;
begin
 w:=blindstats_randomization.lock_workflow(p_workflow_id,'randomization.release');
 if not blindstats_randomization.allowed(w.study_id,p_recipient_id,'randomization.reveal') then raise exception using errcode='42501',message='Recipient is not authorized for revelation.'; end if;
 select * into g from blindstats_randomization.grants where id=p_grant_id;
 if found then
  if g.workflow_id<>w.id or g.actor_id<>auth.uid() or g.recipient_id<>p_recipient_id or g.unit_ids is distinct from p_unit_ids then raise exception 'Disclosure request conflict.'; end if;
 else
  if p_grant_id is null or not blindstats_randomization.valid_units(w.id,p_unit_ids) then raise exception 'Invalid disclosure selection.'; end if;
  insert into blindstats_randomization.grants values(p_grant_id,w.id,auth.uid(),p_recipient_id,clock_timestamp(),p_unit_ids) returning * into g;
 end if;
 return jsonb_build_object('grantId',g.id,'recipientId',g.recipient_id,'authorizedAt',g.authorized_at,'authorizedBy',g.actor_id,'unitIds',g.unit_ids,'revoked',exists(select 1 from blindstats_randomization.revocations where grant_id=g.id));
end; $$;

create function public.revoke_randomization_disclosure_v1(p_workflow_id uuid,p_grant_id uuid)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; r blindstats_randomization.revocations%rowtype;
begin
 w:=blindstats_randomization.lock_workflow(p_workflow_id,'randomization.release',false);
 if not exists(select 1 from blindstats_randomization.grants where id=p_grant_id and workflow_id=w.id) then raise exception 'Disclosure authorization not found.'; end if;
 insert into blindstats_randomization.revocations(grant_id,actor_id) values(p_grant_id,auth.uid()) on conflict(grant_id) do nothing;
 select * into r from blindstats_randomization.revocations where grant_id=p_grant_id;
 return jsonb_build_object('grantId',r.grant_id,'revokedAt',r.revoked_at,'revokedBy',r.actor_id);
end; $$;

create function blindstats_randomization.can_retrieve(p_workflow uuid,p_grant uuid,p_recipient uuid,p_units text[]) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from blindstats_randomization.grants g join blindstats_randomization.workflows w on w.id=g.workflow_id
 join public.study_capabilities c on c.study_id=w.study_id and c.user_id=g.recipient_id and c.capability='randomization.reveal' and c.created_at<=g.authorized_at
 where g.workflow_id=p_workflow and g.id=p_grant and g.recipient_id=p_recipient and p_units <@ g.unit_ids and not exists(select 1 from blindstats_randomization.revocations r where r.grant_id=g.id));
$$;

create function public.reveal_randomization_v1(p_workflow_id uuid,p_event_id uuid,p_grant_id uuid,p_unit_ids text[])
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; e blindstats_randomization.revelations%rowtype; g blindstats_randomization.grants%rowtype; ts timestamptz; cert jsonb; details jsonb;
begin
 w:=blindstats_randomization.lock_workflow(p_workflow_id,'randomization.reveal');
 if not blindstats_randomization.valid_units(w.id,p_unit_ids) or not blindstats_randomization.can_retrieve(w.id,p_grant_id,auth.uid(),p_unit_ids) then raise exception using errcode='42501',message='Disclosure not authorized.'; end if;
 select * into e from blindstats_randomization.revelations where id=p_event_id;
 if found then
  if e.workflow_id<>w.id or e.recipient_id<>auth.uid() or e.grant_id<>p_grant_id or e.unit_ids is distinct from p_unit_ids then raise exception 'Revelation request conflict.'; end if;
  return e.certificate;
 end if;
 if p_event_id is null then raise exception 'Revelation event identifier required.'; end if;
 select * into g from blindstats_randomization.grants where id=p_grant_id;
 ts:=clock_timestamp();
 select jsonb_agg(jsonb_build_object('unitId',u.unit_id,'stratumId',u.stratum_id,'armId',p.arm_id,'assignmentEventId',a.id,'assignedAt',a.assigned_at,
 'firstRevealedAt',coalesce((select min(f.revealed_at) from blindstats_randomization.first_revelations f where f.workflow_id=w.id and f.unit_id=u.unit_id),ts),
 'recipientFirstRevealedAt',coalesce((select f.revealed_at from blindstats_randomization.first_revelations f where f.workflow_id=w.id and f.unit_id=u.unit_id and f.recipient_id=auth.uid()),ts)) order by x.ordinality) into details
 from unnest(p_unit_ids) with ordinality x(unit_id,ordinality) join blindstats_randomization.units u on u.workflow_id=w.id and u.unit_id=x.unit_id
 join blindstats_randomization.positions p on p.workflow_id=u.workflow_id and p.stratum_id=u.stratum_id and p.position=u.position
 join blindstats_randomization.assignments a on a.id=u.assignment_id;
 cert:=blindstats_randomization.base_certificate(w,p_event_id,'revelation') || jsonb_build_object('recipientId',auth.uid(),'grantId',g.id,'authorizedAt',g.authorized_at,'authorizedBy',g.actor_id,'revealedAt',ts,'units',details);
 insert into blindstats_randomization.revelations values(p_event_id,w.id,g.id,auth.uid(),ts,p_unit_ids,cert);
 insert into blindstats_randomization.first_revelations select w.id,x,auth.uid(),p_event_id,ts from unnest(p_unit_ids) x on conflict do nothing;
 return cert;
end; $$;

-- Certificate re-download never creates a new revelation or changes timestamps.
-- Review can see assignment metadata, not revelation certificates of other users.
create function public.get_randomization_certificate_v1(p_workflow_id uuid,p_event_id uuid,p_kind text)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; e blindstats_randomization.revelations%rowtype; a blindstats_randomization.assignments%rowtype;
begin
 select * into w from blindstats_randomization.workflows where id=p_workflow_id for update;
 if not found or auth.uid() is null then raise exception using errcode='42501',message='Certificate not found or access denied.'; end if;
 if p_kind='assignment' then
  select * into a from blindstats_randomization.assignments where workflow_id=w.id and id=p_event_id;
  if found and (blindstats_randomization.allowed(w.study_id,auth.uid(),'randomization.review') or (a.actor_id=auth.uid() and blindstats_randomization.allowed(w.study_id,auth.uid(),'randomization.assign'))) then return a.certificate; end if;
 elsif p_kind='revelation' then
  select * into e from blindstats_randomization.revelations where workflow_id=w.id and id=p_event_id;
  if found and e.recipient_id=auth.uid() and blindstats_randomization.allowed(w.study_id,auth.uid(),'randomization.reveal') and blindstats_randomization.can_retrieve(w.id,e.grant_id,auth.uid(),e.unit_ids) then return e.certificate; end if;
 end if;
 raise exception using errcode='42501',message='Certificate not found or access denied.';
end; $$;

-- Minimal safe workflow discovery/history; no outcomes or positions. Full plan only
-- for configurators (parameters themselves can be predictive). Bounded event lists.
create function public.get_randomization_workflow_v1(p_study_id uuid,p_assignment_offset integer default 0,p_grant_offset integer default 0,p_revelation_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; actor uuid:=auth.uid(); cfg boolean; rev boolean; rel boolean; ass boolean; reviewer boolean;
begin
 if p_assignment_offset is null or p_grant_offset is null or p_revelation_offset is null or least(p_assignment_offset,p_grant_offset,p_revelation_offset)<0 then raise exception 'Invalid history offset.'; end if;
 cfg:=blindstats_randomization.allowed(p_study_id,actor,'randomization.configure');
 rev:=blindstats_randomization.allowed(p_study_id,actor,'randomization.reveal');
 rel:=blindstats_randomization.allowed(p_study_id,actor,'randomization.release');
 ass:=blindstats_randomization.allowed(p_study_id,actor,'randomization.assign');
 reviewer:=blindstats_randomization.allowed(p_study_id,actor,'randomization.review');
 if not (cfg or rev or rel or ass or reviewer) then raise exception using errcode='42501',message='Randomization access denied.'; end if;
 select * into w from blindstats_randomization.workflows where study_id=p_study_id order by activated_at limit 1;
 if not found then return null; end if;
 return jsonb_build_object('workflowId',w.id,'studyId',w.study_id,'activatedAt',w.activated_at,'activatedBy',w.created_by,'planVersion',1,'engineVersion',w.plan->>'engineVersion','method',w.plan->'method'->>'kind','commitment',w.commitment,
 'plan',case when cfg then w.plan else null end,
 'strata',case when ass or cfg then (select jsonb_agg(jsonb_build_object('id',s.value->>'id','capacity',(s.value->>'capacity')::integer,'assignedCount',(select count(*) from blindstats_randomization.units u where u.workflow_id=w.id and u.stratum_id=s.value->>'id')) order by s.ordinality) from jsonb_array_elements(w.plan->'strata') with ordinality s(value,ordinality)) else null end,
 'assignments',coalesce((select jsonb_agg(a.certificate order by a.assigned_at desc) from (select * from blindstats_randomization.assignments where workflow_id=w.id and (reviewer or rel or (ass and actor_id=actor)) order by assigned_at desc,id limit 25 offset p_assignment_offset) a),'[]'::jsonb),
 'grants',coalesce((select jsonb_agg(to_jsonb(g) order by g.authorized_at desc) from (select g.id,g.actor_id,g.recipient_id,g.authorized_at,g.unit_ids,r.revoked_at,r.actor_id as revoked_by, (blindstats_randomization.allowed(w.study_id,g.recipient_id,'randomization.reveal') and blindstats_randomization.can_retrieve(w.id,g.id,g.recipient_id,g.unit_ids)) as available from blindstats_randomization.grants g left join blindstats_randomization.revocations r on r.grant_id=g.id where g.workflow_id=w.id and (rel or reviewer or (rev and g.recipient_id=actor)) order by g.authorized_at desc,g.id limit 25 offset p_grant_offset) g),'[]'::jsonb),
 'revelations',coalesce((select jsonb_agg(to_jsonb(e) order by e.revealed_at desc) from (select id,grant_id,recipient_id,revealed_at,unit_ids from blindstats_randomization.revelations where workflow_id=w.id and (reviewer or (rev and recipient_id=actor)) order by revealed_at desc,id limit 25 offset p_revelation_offset) e),'[]'::jsonb));
end; $$;

-- Existing Study managers may provision members for this workflow by email.
-- Replace only randomization capabilities; the legacy blinding role is untouched.
create function public.set_randomization_capabilities_v1(p_study_id uuid,p_email text,p_capabilities text[])
returns uuid language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare target uuid; actor uuid:=auth.uid();
begin
 perform 1 from public.studies where id=p_study_id and lifecycle='active' for update;
 if not found or not blindstats_randomization.allowed(p_study_id,actor,'membership.manage') or not blindstats_randomization.allowed(p_study_id,actor,'capability.manage') then raise exception using errcode='42501',message='Study membership and capability management required.'; end if;
 if p_capabilities is null or cardinality(p_capabilities)>5 or array_position(p_capabilities,null) is not null or (select count(distinct x) from unnest(p_capabilities) x)<>cardinality(p_capabilities) or not p_capabilities <@ array['randomization.configure','randomization.assign','randomization.release','randomization.reveal','randomization.review']::text[] then raise exception 'Invalid randomization capabilities.'; end if;
 if char_length(btrim(coalesce(p_email,''))) not between 1 and 320 then raise exception 'Valid account email required.'; end if;
 select id into target from auth.users where lower(email)=lower(btrim(p_email)) limit 1;
 if not found then raise exception 'No existing account found for that email.'; end if;
 perform 1 from blindstats_randomization.workflows where study_id=p_study_id for update;
 if cardinality(p_capabilities)>0 then
  insert into public.study_memberships(study_id,user_id,added_by) values(p_study_id,target,actor) on conflict do nothing;
 end if;
 delete from public.study_capabilities where study_id=p_study_id and user_id=target and capability like 'randomization.%' and not capability=any(p_capabilities);
 insert into public.study_capabilities(study_id,user_id,capability,granted_by,created_at)
 select p_study_id,target,x,actor,clock_timestamp() from unnest(p_capabilities) x on conflict do nothing;
 return target;
end; $$;
revoke all on function public.set_randomization_capabilities_v1(uuid,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.set_randomization_capabilities_v1(uuid,text,text[]) to authenticated;

revoke all on all functions in schema blindstats_randomization from public,anon,authenticated,service_role;
revoke all on function public.activate_randomization_v1(uuid,uuid,uuid,jsonb,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.activate_randomization_v1(uuid,uuid,uuid,jsonb,jsonb,text) to service_role;
revoke all on function public.assign_randomization_v1(uuid,uuid,jsonb),public.authorize_randomization_disclosure_v1(uuid,uuid,uuid,text[]),public.revoke_randomization_disclosure_v1(uuid,uuid),public.reveal_randomization_v1(uuid,uuid,uuid,text[]),public.get_randomization_certificate_v1(uuid,uuid,text),public.get_randomization_workflow_v1(uuid,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.assign_randomization_v1(uuid,uuid,jsonb),public.authorize_randomization_disclosure_v1(uuid,uuid,uuid,text[]),public.revoke_randomization_disclosure_v1(uuid,uuid),public.reveal_randomization_v1(uuid,uuid,uuid,text[]),public.get_randomization_certificate_v1(uuid,uuid,text),public.get_randomization_workflow_v1(uuid,integer,integer,integer) to authenticated;
commit;
