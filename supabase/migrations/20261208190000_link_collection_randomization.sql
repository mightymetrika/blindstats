-- v50: opt-in enrollment linkage. Existing standalone workflows remain usable.
begin;
create table blindstats_collection.assignment_links (
 study_id uuid primary key references public.studies(id),
 workflow_id uuid not null unique references blindstats_randomization.workflows(id),
 unit_type text not null,
 occasion_id uuid not null,
 instrument_id uuid not null,
 instrument_version integer not null,
 configured_by uuid not null,
 configured_at timestamptz not null default clock_timestamp(),
 foreign key(study_id,occasion_id) references blindstats_collection.occasions(study_id,id),
 foreign key(study_id,instrument_id,instrument_version) references blindstats_collection.instrument_versions(study_id,instrument_id,version)
);
create table blindstats_collection.enrollment_commitments (
 id uuid primary key default gen_random_uuid(),
 study_id uuid not null references blindstats_collection.assignment_links(study_id),
 unit_id uuid not null,
 task_id uuid not null,
 response_revision integer not null,
 decision_revision integer not null check(decision_revision>0),
 eligible boolean not null,
 stratum_id text,
 check((eligible and stratum_id is not null) or (not eligible and stratum_id is null)),
 eligibility_note text not null check(char_length(btrim(eligibility_note)) between 1 and 500),
 committed_by uuid not null,
 committed_at timestamptz not null default clock_timestamp(),
 unique(study_id,unit_id,decision_revision),
 foreign key(study_id,unit_id) references blindstats_collection.units(study_id,id),
 foreign key(study_id,task_id,response_revision) references blindstats_collection.responses(study_id,task_id,revision)
);
create table blindstats_collection.assignment_consumptions (
 commitment_id uuid primary key references blindstats_collection.enrollment_commitments(id),
 workflow_id uuid not null,
 assignment_id uuid not null,
 unit_id text not null,
 unique(workflow_id,unit_id),
 foreign key(workflow_id,assignment_id) references blindstats_randomization.assignments(workflow_id,id)
);
do $$ declare t text; begin
 foreach t in array array['assignment_links','enrollment_commitments','assignment_consumptions'] loop
  execute format('alter table blindstats_collection.%I enable row level security',t);
  execute format('create trigger immutable_record before update or delete on blindstats_collection.%I for each row execute function blindstats_collection.immutable()',t);
 end loop;
end; $$;

-- Conservative role separation for linked Studies only. Scoped outcome-entry
-- accounts must not hold other Study capabilities or a prior revelation record.
-- Administrator access is not a blinded-assessor role. This is a permission
-- boundary, not a guarantee about knowledge obtained outside the application.
create function blindstats_collection.linked_staff_safe(p_study uuid,p_user uuid) returns boolean
language sql stable set search_path='' as $$
 select not exists(select 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=p_user and c.capability<>'collection.enter')
 and not exists(select 1 from blindstats_randomization.revelations r join blindstats_randomization.workflows w on w.id=r.workflow_id where w.study_id=p_study and r.recipient_id=p_user);
$$;
create or replace function blindstats_collection.staff_eligible(p_study uuid,p_user uuid) returns boolean language sql stable set search_path='' as $$
 select p_user is not null and not exists(select 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=p_user and c.capability in ('analysis.lock','unblinding.request','unblinded.receive'))
 and (not exists(select 1 from blindstats_collection.assignment_links where study_id=p_study) or blindstats_collection.linked_staff_safe(p_study,p_user));
$$;
create function blindstats_collection.guard_linked_grant() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.studies where id=new.study_id for update;
 if exists(select 1 from blindstats_collection.assignment_links where study_id=new.study_id) then
  -- A revelation may have passed its permission check before a concurrent
  -- capability revocation. Wait for that transaction before testing history.
  perform 1 from blindstats_randomization.workflows w join blindstats_collection.assignment_links l on l.workflow_id=w.id where l.study_id=new.study_id for update of w;
  if not blindstats_collection.linked_staff_safe(new.study_id,new.user_id) then
   raise exception 'Linked collection personnel require a separate collection-only account without prior allocation disclosure.';
  end if;
 end if;
 return new;
end; $$;
create trigger guard_linked_grant before insert on blindstats_collection.task_grants for each row execute function blindstats_collection.guard_linked_grant();
create function blindstats_collection.guard_linked_capability() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.capability<>'collection.enter' then
  -- Also lock in unlinked Studies to serialize with opt-in.
  perform 1 from public.studies where id=new.study_id for update;
  if exists(select 1 from blindstats_collection.assignment_links where study_id=new.study_id) and exists(select 1 from blindstats_collection.task_grants where study_id=new.study_id and user_id=new.user_id) then
   raise exception 'Revoke collection task grants before granting other capabilities in a linked Study.';
  end if;
 end if;
 return new;
end; $$;
create trigger guard_linked_collection_capability before insert on public.study_capabilities for each row execute function blindstats_collection.guard_linked_capability();

create or replace function public.collection_grant_task_v1(p_study_id uuid,p_task_id uuid,p_email text) returns uuid
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if not exists(select 1 from blindstats_collection.tasks where study_id=p_study_id and id=p_task_id) then raise exception 'Collection task not found.'; end if;
 if char_length(btrim(coalesce(p_email,''))) not between 1 and 320 then raise exception 'Enter an existing account email.'; end if;
 select id into target from auth.users where lower(email)=lower(btrim(p_email)) limit 1;
 if target is null then raise exception 'No existing account found for that email.'; end if;
 if exists(select 1 from blindstats_collection.assignment_links where study_id=p_study_id) and not blindstats_collection.linked_staff_safe(p_study_id,target) then raise exception 'Linked collection personnel require a separate collection-only account without prior allocation disclosure.'; end if;
 if not blindstats_collection.staff_eligible(p_study_id,target) then raise exception 'Analyst-side accounts cannot receive collection task grants.'; end if;
 if exists(select 1 from blindstats_collection.task_grants where study_id=p_study_id and task_id=p_task_id and user_id=target) then return target; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_task_id,target,'grant'));
 insert into public.study_memberships(study_id,user_id,added_by) values(p_study_id,target,auth.uid()) on conflict do nothing;
 insert into public.study_capabilities(study_id,user_id,capability,granted_by) values(p_study_id,target,'collection.enter',auth.uid()) on conflict do nothing;
 insert into blindstats_collection.task_grants(study_id,task_id,user_id,granted_by) values(p_study_id,p_task_id,target,auth.uid());
 return target;
end; $$;
-- Select the enrollment occasion, instrument version and assignment-unit type
-- from an existing task. Root assignment units support individuals or clusters;
-- their direct children may be observed independently. No implicit enrollment.
create function public.collection_enable_assignment_link_v1(p_study_id uuid,p_task_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare w blindstats_randomization.workflows%rowtype; t blindstats_collection.tasks%rowtype; u blindstats_collection.units%rowtype; l blindstats_collection.assignment_links%rowtype;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if not blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.configure') then raise exception using errcode='42501',message='Randomization configuration access required.'; end if;
 select * into w from blindstats_randomization.workflows where study_id=p_study_id for update;
 if not found then raise exception 'Activate a randomization plan first.'; end if;
 select * into t from blindstats_collection.tasks where study_id=p_study_id and id=p_task_id;
 if not found then raise exception 'Select an enrollment task.'; end if;
 select * into u from blindstats_collection.units where study_id=p_study_id and id=t.unit_id;
 if u.parent_id is not null then raise exception 'Choose a root assignment unit.'; end if;
 select * into l from blindstats_collection.assignment_links where study_id=p_study_id;
 if found then
  if (l.workflow_id,l.unit_type,l.occasion_id,l.instrument_id,l.instrument_version) is not distinct from (w.id,u.unit_type,t.occasion_id,t.instrument_id,t.instrument_version) then return true; end if;
  raise exception 'Enrollment linkage is immutable.';
 end if;
 if exists(select 1 from blindstats_randomization.assignments where workflow_id=w.id) then raise exception 'Enrollment linkage must be enabled before the first assignment.'; end if;
 if exists(select 1 from blindstats_collection.task_grants g where g.study_id=p_study_id and not blindstats_collection.linked_staff_safe(p_study_id,g.user_id)) then raise exception 'Resolve incompatible collection personnel grants before enabling linkage.'; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(w.id,u.unit_type,t.occasion_id,t.instrument_id,t.instrument_version));
 insert into blindstats_collection.assignment_links(study_id,workflow_id,unit_type,occasion_id,instrument_id,instrument_version,configured_by) values(p_study_id,w.id,u.unit_type,t.occasion_id,t.instrument_id,t.instrument_version,auth.uid());
 return true;
end; $$;

-- An eligible unit is explicitly attested by the researcher. The full immutable
-- response revision is referenced, not copied or interpreted by an algorithm.
-- A corrected response requires a new commitment before assignment. A commitment
-- can be superseded or withdrawn with an explicit new decision. This slice does not infer eligibility.
create function public.collection_commit_enrollment_v1(p_study_id uuid,p_task_id uuid,p_expected_revision integer,p_expected_decision_revision integer,p_eligible boolean,p_stratum_id text,p_eligibility_note text) returns uuid
language plpgsql security definer set search_path='' as $$
declare l blindstats_collection.assignment_links%rowtype; t blindstats_collection.tasks%rowtype; u blindstats_collection.units%rowtype; c blindstats_collection.enrollment_commitments%rowtype; result uuid; current_decision integer; note text:=btrim(coalesce(p_eligibility_note,''));
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 select * into l from blindstats_collection.assignment_links where study_id=p_study_id;
 if not found then raise exception 'Enable enrollment linkage first.'; end if;
 select * into t from blindstats_collection.tasks where study_id=p_study_id and id=p_task_id;
 if not found then raise exception 'Select an enrollment task.'; end if;
 select * into u from blindstats_collection.units where study_id=p_study_id and id=t.unit_id;
 if u.parent_id is not null or (u.unit_type,t.occasion_id,t.instrument_id,t.instrument_version) is distinct from (l.unit_type,l.occasion_id,l.instrument_id,l.instrument_version) then raise exception 'Task does not match the linked enrollment definition.'; end if;
 if p_expected_revision is null or p_expected_revision<1 or p_expected_revision is distinct from (select max(revision) from blindstats_collection.responses where study_id=p_study_id and task_id=t.id) then raise exception 'Enrollment response is missing or stale.'; end if;
 if p_expected_decision_revision is null or p_expected_decision_revision<0 or p_eligible is null or char_length(note) not between 1 and 500 or
  (p_eligible and (p_stratum_id is null or not exists(select 1 from blindstats_randomization.workflows w cross join lateral jsonb_array_elements(w.plan->'strata') s where w.id=l.workflow_id and s->>'id'=p_stratum_id))) or (not p_eligible and p_stratum_id is not null) then raise exception 'Record a justified eligibility decision and, if eligible, choose a valid stratum.'; end if;
 select * into c from blindstats_collection.enrollment_commitments where study_id=p_study_id and unit_id=u.id order by decision_revision desc limit 1;
 current_decision:=coalesce(c.decision_revision,0);
 if current_decision=p_expected_decision_revision+1 and c.committed_by=auth.uid() and (c.task_id,c.response_revision,c.eligible,c.stratum_id,c.eligibility_note) is not distinct from (t.id,p_expected_revision,p_eligible,p_stratum_id,note) then return c.id; end if;
 if current_decision<>p_expected_decision_revision then raise exception 'Enrollment decision changed. Reload before committing.'; end if;
 if exists(select 1 from blindstats_randomization.units where workflow_id=l.workflow_id and unit_id=u.research_id) then raise exception 'Assignment already recorded; enrollment history cannot be replaced.'; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(t.id,u.id,p_expected_revision,p_expected_decision_revision,p_eligible,p_stratum_id,note));
 -- Reserve the small immutable assignment linkage record in advance for eligible decisions.
 if p_eligible then perform blindstats_collection.charge(p_study_id,jsonb_build_array(l.workflow_id,u.research_id,'assignment linkage')); end if;
 insert into blindstats_collection.enrollment_commitments(study_id,unit_id,task_id,response_revision,decision_revision,eligible,stratum_id,eligibility_note,committed_by) values(p_study_id,u.id,t.id,p_expected_revision,current_decision+1,p_eligible,p_stratum_id,note,auth.uid()) returning id into result;
 return result;
end; $$;

-- A guard in the actual allocation-slot transaction (not merely a UI check).
-- The assignment RPC locks Study then workflow, matching collection writes and
-- linkage activation. No response correction can slip between check and use.
create function blindstats_collection.consume_enrollment() returns trigger
language plpgsql set search_path='' as $$
declare l blindstats_collection.assignment_links%rowtype; c blindstats_collection.enrollment_commitments%rowtype;
begin
 select * into l from blindstats_collection.assignment_links where workflow_id=new.workflow_id;
 if not found then return new; end if;
 select e.* into c from blindstats_collection.enrollment_commitments e join blindstats_collection.units u on (u.study_id,u.id)=(e.study_id,e.unit_id)
 where e.study_id=l.study_id and u.research_id=new.unit_id and e.decision_revision=(select max(x.decision_revision) from blindstats_collection.enrollment_commitments x where x.study_id=e.study_id and x.unit_id=e.unit_id) and e.eligible and e.response_revision=(select max(r.revision) from blindstats_collection.responses r where r.study_id=e.study_id and r.task_id=e.task_id);
 if not found or c.stratum_id is distinct from new.stratum_id then raise exception 'Linked assignment requires current committed enrollment and matching stratum.'; end if;
 insert into blindstats_collection.assignment_consumptions(commitment_id,workflow_id,assignment_id,unit_id) values(c.id,new.workflow_id,new.assignment_id,new.unit_id);
 return new;
end; $$;
create trigger consume_collection_enrollment before insert on blindstats_randomization.units for each row execute function blindstats_collection.consume_enrollment();

create or replace function public.assign_randomization_v1(p_workflow_id uuid,p_event_id uuid,p_roster jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare w blindstats_randomization.workflows%rowtype; e blindstats_randomization.assignments%rowtype; item jsonb; sid text; uid text; pos integer; ts timestamptz; cert jsonb;
begin
 -- Serialize with linkage configuration and response corrections before workflow lock.
 perform 1 from public.studies s join blindstats_randomization.workflows rw on rw.study_id=s.id
 where rw.id=p_workflow_id and blindstats_randomization.allowed(s.id,auth.uid(),'randomization.assign') for update of s;
 if not found then raise exception using errcode='42501',message='Randomization workflow not found or access denied.'; end if;
 w:=blindstats_randomization.lock_workflow(p_workflow_id,'randomization.assign');
 perform 1 from public.study_capabilities c where c.study_id=w.study_id and c.user_id=auth.uid() and c.capability='randomization.assign' for share;
 if not found then raise exception using errcode='42501',message='Randomization workflow not found or access denied.'; end if;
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

-- Admin-only enrollment status and history, bounded to one selected task.
create function public.collection_assignment_status_v1(p_study_id uuid,p_task_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l blindstats_collection.assignment_links%rowtype; w blindstats_randomization.workflows%rowtype; history jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select * into w from blindstats_randomization.workflows where study_id=p_study_id;
 if not found then return jsonb_build_object('mode','no_plan'); end if;
 select * into l from blindstats_collection.assignment_links where study_id=p_study_id;
 if not found then return jsonb_build_object('mode','standalone','canEnable',blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.configure') and not exists(select 1 from blindstats_randomization.assignments where workflow_id=w.id)); end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.decision_revision desc),'[]'::jsonb) into history from (
  select e.id,e.response_revision,e.decision_revision,e.eligible,e.stratum_id,e.eligibility_note,e.committed_at,e.committed_by,a.assignment_id
  from blindstats_collection.enrollment_commitments e left join blindstats_collection.assignment_consumptions a on a.commitment_id=e.id
  where e.study_id=p_study_id and e.task_id=p_task_id order by e.decision_revision desc limit 50
 ) q;
 return jsonb_build_object('mode','linked','unitType',l.unit_type,'occasion',(select label from blindstats_collection.occasions where study_id=p_study_id and id=l.occasion_id),'instrument',(select definition->>'title' from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=l.instrument_id and version=l.instrument_version),'version',l.instrument_version,'matchesTask',exists(select 1 from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id) where t.study_id=p_study_id and t.id=p_task_id and u.parent_id is null and (u.unit_type,t.occasion_id,t.instrument_id,t.instrument_version)=(l.unit_type,l.occasion_id,l.instrument_id,l.instrument_version)),'strata',(select jsonb_agg(s->>'id') from jsonb_array_elements(w.plan->'strata') s),'history',history);
end; $$;

-- Assignment operators see only ready pseudonymous identifiers and strata, not
-- source responses or eligibility notes. The first 1,000 ready units are returned;
-- the existing assignment interface permits explicit review and later batches.
create function public.collection_assignment_mode_v1(p_study_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not (blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.assign') or blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.reveal')) then raise exception using errcode='42501',message='Randomization access denied.'; end if;
 return exists(select 1 from blindstats_collection.assignment_links where study_id=p_study_id);
end; $$;
create function public.collection_ready_roster_v1(p_study_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare l blindstats_collection.assignment_links%rowtype; result jsonb;
begin
 if not blindstats_randomization.allowed(p_study_id,auth.uid(),'randomization.assign') then raise exception using errcode='42501',message='Randomization assignment access denied.'; end if;
 select * into l from blindstats_collection.assignment_links where study_id=p_study_id;
 if not found then raise exception 'Enrollment linkage is not enabled.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('unitId',q.research_id,'stratumId',q.stratum_id) order by q.research_id),'[]'::jsonb) into result from (
 select u.research_id,e.stratum_id from blindstats_collection.enrollment_commitments e join blindstats_collection.units u on (u.study_id,u.id)=(e.study_id,e.unit_id)
 where e.study_id=p_study_id and e.decision_revision=(select max(x.decision_revision) from blindstats_collection.enrollment_commitments x where x.study_id=e.study_id and x.unit_id=e.unit_id) and e.eligible and e.response_revision=(select max(r.revision) from blindstats_collection.responses r where r.study_id=e.study_id and r.task_id=e.task_id)
 and not exists(select 1 from blindstats_randomization.units a where a.workflow_id=l.workflow_id and a.unit_id=u.research_id)
 order by u.research_id limit 1000
 ) q;
 return result;
end; $$;
-- Add a join key only for integrated exports; never access positions, grants or allocations.
create or replace function public.collection_export_v1(p_study_id uuid,p_instrument_id uuid,p_version integer,p_occasion_id uuid default null,p_research_prefix text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d jsonb; result jsonb; total bigint; bytes bigint; link blindstats_collection.assignment_links%rowtype;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select definition into d from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=p_version;
 if not found then raise exception 'Instrument version not found.'; end if;
 if p_research_prefix is not null and p_research_prefix !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$' then raise exception 'Invalid research identifier prefix.'; end if;
 if p_occasion_id is not null and not exists(select 1 from blindstats_collection.occasions where study_id=p_study_id and id=p_occasion_id) then raise exception 'Collection occasion not found.'; end if;
 -- Serialize against collection writes (also for archived reads), so count
 -- and snapshot cannot disagree under READ COMMITTED.
 perform 1 from public.studies where id=p_study_id for share;
 select * into link from blindstats_collection.assignment_links where study_id=p_study_id;
 with export_rows as materialized (
 select t.id as task_id,u.research_id,u.unit_type,parent.research_id as parent_research_id,o.id as occasion_id,o.label as occasion,
 coalesce(r.revision,0) as revision,r.answers,r.recorded_at,
 case when link.workflow_id is not null and u.parent_id is null and u.unit_type=link.unit_type then u.research_id
      when link.workflow_id is not null and parent.parent_id is null and parent.unit_type=link.unit_type then parent.research_id
      else null end as assignment_unit_research_id
 from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id)
 left join blindstats_collection.units parent on (parent.study_id,parent.id)=(u.study_id,u.parent_id)
 join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id)
 left join lateral (select revision,answers,recorded_at from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id order by revision desc limit 1) r on true
 where t.study_id=p_study_id and t.instrument_id=p_instrument_id and t.instrument_version=p_version and (p_occasion_id is null or t.occasion_id=p_occasion_id) and (p_research_prefix is null or starts_with(u.research_id,p_research_prefix))
 order by u.research_id,o.label,t.id limit 1001
 ), sizes as (select count(*) as n,coalesce(sum(octet_length((case when link.workflow_id is null then to_jsonb(export_rows)-'assignment_unit_research_id' else to_jsonb(export_rows) end)::text)),0) as b from export_rows)
 select n,b,case when n<=1000 and b<=8388608 then (select jsonb_agg(case when link.workflow_id is null then to_jsonb(export_rows)-'assignment_unit_research_id' else to_jsonb(export_rows) end order by research_id,occasion,task_id) from export_rows) end into total,bytes,result from sizes;
 if total>1000 or bytes>8388608 then raise exception 'Export exceeds 1,000 assessments or 8 MiB. Choose one collection occasion or a narrower research ID prefix.'; end if;
 return jsonb_build_object('schemaVersion',1,'study_id',p_study_id,'instrument_id',p_instrument_id,'instrument_version',p_version,'occasion_id',p_occasion_id,'research_prefix',p_research_prefix,'definition',d,'rows',coalesce(result,'[]'::jsonb),'exported_at',clock_timestamp()) || case when link.workflow_id is null then '{}'::jsonb else jsonb_build_object('assignment_workflow_id',link.workflow_id) end;
end; $$;
revoke all on all tables in schema blindstats_collection from public,anon,authenticated,service_role;
revoke all on all functions in schema blindstats_collection from public,anon,authenticated,service_role;
revoke all on function public.collection_enable_assignment_link_v1(uuid,uuid),public.collection_commit_enrollment_v1(uuid,uuid,integer,integer,boolean,text,text),public.collection_assignment_status_v1(uuid,uuid),public.collection_assignment_mode_v1(uuid),public.collection_ready_roster_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.collection_enable_assignment_link_v1(uuid,uuid),public.collection_commit_enrollment_v1(uuid,uuid,integer,integer,boolean,text,text),public.collection_assignment_status_v1(uuid,uuid),public.collection_assignment_mode_v1(uuid),public.collection_ready_roster_v1(uuid) to authenticated;
commit;
