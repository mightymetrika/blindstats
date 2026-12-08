-- v50 standalone collection completion. No randomization or billing changes.
begin;
alter table public.study_capabilities drop constraint study_capabilities_value_valid;
alter table public.study_capabilities add constraint study_capabilities_value_valid check (capability in (
 'study.manage','membership.manage','capability.manage','blinding.configure','blinding.create',
 'analysis.lock','unblinding.request','unblinding.authorize','unblinded.receive','audit.view',
 'randomization.configure','randomization.assign','randomization.release','randomization.reveal','randomization.review','collection.enter'));

-- A scope is tied to the current capability row. Membership removal and the
-- existing analyst-role replacement delete scopes through the foreign key.
create table blindstats_collection.task_grants (
 study_id uuid not null, task_id uuid not null, user_id uuid not null,
 capability text not null default 'collection.enter' check(capability='collection.enter'),
 granted_by uuid not null, granted_at timestamptz not null default clock_timestamp(),
 primary key(study_id,task_id,user_id),
 foreign key(study_id,task_id) references blindstats_collection.tasks(study_id,id),
 foreign key(study_id,user_id,capability) references public.study_capabilities(study_id,user_id,capability) on delete cascade
);
create index collection_task_grants_user_idx on blindstats_collection.task_grants(study_id,user_id,task_id);
create table blindstats_collection.task_grant_events (
 id bigint generated always as identity primary key, study_id uuid not null, task_id uuid not null,
 user_id uuid not null, actor_id uuid, action text not null check(action in ('grant','revoke')),
 occurred_at timestamptz not null default clock_timestamp()
);
create function blindstats_collection.audit_task_grant() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='INSERT' then
  insert into blindstats_collection.task_grant_events(study_id,task_id,user_id,actor_id,action) values(new.study_id,new.task_id,new.user_id,auth.uid(),'grant');
  return new;
 end if;
 insert into blindstats_collection.task_grant_events(study_id,task_id,user_id,actor_id,action) values(old.study_id,old.task_id,old.user_id,auth.uid(),'revoke');
 return old;
end; $$;
create trigger audit_task_grant after insert or delete on blindstats_collection.task_grants for each row execute function blindstats_collection.audit_task_grant();
create trigger immutable_grant_event before update or delete on blindstats_collection.task_grant_events for each row execute function blindstats_collection.immutable();
create function blindstats_collection.is_admin(p_study uuid) returns boolean language sql stable set search_path='' as $$
 select auth.uid() is not null and public.has_study_capability(p_study,'study.manage') and public.has_study_capability(p_study,'membership.manage') and public.has_study_capability(p_study,'capability.manage');
$$;
create function blindstats_collection.staff_eligible(p_study uuid,p_user uuid) returns boolean language sql stable set search_path='' as $$
 select p_user is not null and not exists(select 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=p_user and c.capability in ('analysis.lock','unblinding.request','unblinded.receive'));
$$;
-- A direct capability insertion cannot create mixed analyst/task-entry access.
create function blindstats_collection.guard_task_capability() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.capability in ('collection.enter','analysis.lock','unblinding.request','unblinded.receive') then
  perform 1 from public.studies where id=new.study_id for update;
  if new.capability='collection.enter' and not blindstats_collection.staff_eligible(new.study_id,new.user_id) then
   raise exception 'Analyst-side accounts cannot receive collection entry capability.';
  elsif new.capability<>'collection.enter' and exists(select 1 from blindstats_collection.task_grants g where g.study_id=new.study_id and g.user_id=new.user_id) then
   raise exception 'Revoke collection task grants before assigning analyst-side capabilities.';
  end if;
 end if;
 return new;
end; $$;
create trigger guard_collection_task_capability before insert on public.study_capabilities for each row execute function blindstats_collection.guard_task_capability();
create function blindstats_collection.assert_task_access(p_study uuid,p_task uuid,p_write boolean) returns void language plpgsql set search_path='' as $$
declare s public.studies%rowtype;
begin
 if blindstats_collection.is_admin(p_study) then perform blindstats_collection.assert_access(p_study,p_write); return; end if;
 if auth.uid() is null then raise exception using errcode='42501',message='Collection task access denied.'; end if;
 if p_write then select * into s from public.studies where id=p_study for update;
 else select * into s from public.studies where id=p_study for share; end if;
 if not found or s.file_protection is distinct from 'managed_at_rest_v1' or not blindstats_collection.staff_eligible(p_study,auth.uid()) then raise exception using errcode='42501',message='Collection task access denied.'; end if;
 if p_write and s.lifecycle<>'active' then raise exception 'Study is archived.'; end if;
 -- Lock the capability before the dependent scope, matching cascading deletion.
 perform 1 from public.study_capabilities c where c.study_id=p_study and c.user_id=auth.uid() and c.capability='collection.enter' for share;
 if not found then raise exception using errcode='42501',message='Collection task access denied.'; end if;
 perform 1 from blindstats_collection.task_grants g where g.study_id=p_study and g.task_id=p_task and g.user_id=auth.uid() for share;
 if not found then raise exception using errcode='42501',message='Collection task access denied.'; end if;
end; $$;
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
  if exists(select 1 from blindstats_collection.task_grants g where g.study_id=p_study_id and g.user_id=v_target_user_id) then
    raise exception 'Revoke collection task grants before assigning a blinded analyst.';
  end if;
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

-- Grant by exact existing account email; create membership but no other capability.
create function public.collection_grant_task_v1(p_study_id uuid,p_task_id uuid,p_email text) returns uuid
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if not exists(select 1 from blindstats_collection.tasks where study_id=p_study_id and id=p_task_id) then raise exception 'Collection task not found.'; end if;
 if char_length(btrim(coalesce(p_email,''))) not between 1 and 320 then raise exception 'Enter an existing account email.'; end if;
 select id into target from auth.users where lower(email)=lower(btrim(p_email)) limit 1;
 if target is null then raise exception 'No existing account found for that email.'; end if;
 if not blindstats_collection.staff_eligible(p_study_id,target) then raise exception 'Analyst-side accounts cannot receive collection task grants.'; end if;
 if exists(select 1 from blindstats_collection.task_grants where study_id=p_study_id and task_id=p_task_id and user_id=target) then return target; end if;
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_task_id,target,'grant'));
 insert into public.study_memberships(study_id,user_id,added_by) values(p_study_id,target,auth.uid()) on conflict do nothing;
 insert into public.study_capabilities(study_id,user_id,capability,granted_by) values(p_study_id,target,'collection.enter',auth.uid()) on conflict do nothing;
 insert into blindstats_collection.task_grants(study_id,task_id,user_id,granted_by) values(p_study_id,p_task_id,target,auth.uid());
 return target;
end; $$;
create function public.collection_revoke_task_v1(p_study_id uuid,p_task_id uuid,p_user_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 -- Revocation remains possible on archived or over-quota Studies.
 perform 1 from public.studies where id=p_study_id for update;
 perform blindstats_collection.assert_access(p_study_id,false);
 perform 1 from public.study_capabilities c where c.study_id=p_study_id and c.user_id=auth.uid() and c.capability in ('study.manage','membership.manage','capability.manage') order by c.capability for share;
 if not blindstats_collection.is_admin(p_study_id) then raise exception using errcode='42501',message='Collection access denied.'; end if;
 delete from blindstats_collection.task_grants where study_id=p_study_id and task_id=p_task_id and user_id=p_user_id;
 return true;
end; $$;
create function public.collection_task_grants_v1(p_study_id uuid,p_task_id uuid,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 if p_offset is null or p_offset<0 then raise exception 'Invalid offset.'; end if;
 select jsonb_agg(to_jsonb(q)) into result from (select g.user_id,u.email,g.granted_at from blindstats_collection.task_grants g left join auth.users u on u.id=g.user_id where g.study_id=p_study_id and g.task_id=p_task_id order by g.granted_at,g.user_id limit 51 offset p_offset) q;
 return coalesce(result,'[]'::jsonb);
end; $$;
create function public.collection_my_tasks_v1(p_study_id uuid,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.has_study_capability(p_study_id,'collection.enter') or not blindstats_collection.staff_eligible(p_study_id,auth.uid()) or not exists(select 1 from public.studies where id=p_study_id and file_protection='managed_at_rest_v1') then raise exception using errcode='42501',message='Collection task access denied.'; end if;
 if p_offset is null or p_offset<0 then raise exception 'Invalid offset.'; end if;
 select jsonb_agg(to_jsonb(q)) into result from (
 select t.id,u.research_id,o.label as occasion,v.definition->>'title' as title,t.instrument_version,coalesce((select max(r.revision) from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id),0) as revision
 from blindstats_collection.task_grants g join blindstats_collection.tasks t on (t.study_id,t.id)=(g.study_id,g.task_id)
 join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id)
 join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id)
 join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version)
 where g.study_id=p_study_id and g.user_id=auth.uid() order by t.created_at,t.id limit 51 offset p_offset) q;
 return coalesce(result,'[]'::jsonb);
end; $$;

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
 perform blindstats_collection.charge(p_study_id,jsonb_build_array(p_answers,p_reason));
 insert into blindstats_collection.responses(study_id,task_id,revision,answers,reason,entry_actor_id,entry_mode) values(p_study_id,p_task_id,latest+1,p_answers,p_reason,auth.uid(),'study_personnel');
 return latest+1;
end; $$;
create or replace function public.collection_get_task_v1(p_study_id uuid,p_task_id uuid,p_revision integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_task_access(p_study_id,p_task_id,false);
 if p_revision is not null and not blindstats_collection.is_admin(p_study_id) then raise exception using errcode='42501',message='Response history requires collection administration.'; end if;
 select jsonb_build_object('id',t.id,'research_id',u.research_id,'occasion',o.label,'instrument_id',t.instrument_id,'instrument_version',t.instrument_version,'definition',v.definition,'latest_revision',coalesce((select max(r.revision) from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id),0),'response',(select to_jsonb(r) from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id and (p_revision is null or r.revision=p_revision) order by r.revision desc limit 1)) into result
 from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id) join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id) join blindstats_collection.instrument_versions v on (v.study_id,v.instrument_id,v.version)=(t.study_id,t.instrument_id,t.instrument_version) where t.study_id=p_study_id and t.id=p_task_id;
 if not found then raise exception 'Collection task not found.'; end if;
 if p_revision is not null and result->'response'='null'::jsonb then raise exception 'Response revision not found.'; end if;
 if not blindstats_collection.is_admin(p_study_id) and result->'response' <> 'null'::jsonb then
  result:=jsonb_set(result,'{response}',(result->'response')-array['entry_actor_id','reason','study_id','task_id']);
 end if;
 return result;
end; $$;

-- One shared durable draft per instrument. Explicit optimistic revision;
-- drafts may have blank wording but must have valid identifiers/types/codes.
create sequence blindstats_collection.draft_revision_seq as integer;
create table blindstats_collection.drafts (
 study_id uuid not null references public.studies(id), instrument_id uuid not null,
 base_version integer not null check(base_version>=0), revision integer not null check(revision>0), definition jsonb not null,
 saved_by uuid not null, saved_at timestamptz not null default clock_timestamp(), charged_bytes bigint not null check(charged_bytes>0),
 primary key(study_id,instrument_id)
);
create function blindstats_collection.validate_draft(d jsonb) returns void language plpgsql immutable set search_path='' as $$
declare candidate jsonb:=d; i integer; j integer; item jsonb; opt jsonb;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>131072 or jsonb_typeof(d->'items') is distinct from 'array' or jsonb_typeof(d->'title') is distinct from 'string' then raise exception 'Invalid draft definition.'; end if;
 if btrim(d->>'title')='' then candidate:=jsonb_set(candidate,'{title}','"Draft"'); end if;
 for i in 0..jsonb_array_length(d->'items')-1 loop
  item:=d->'items'->i;
  if jsonb_typeof(item->'label')='string' and btrim(item->>'label')='' then candidate:=jsonb_set(candidate,array['items',i::text,'label'],'"Draft"'); end if;
  if jsonb_typeof(item->'options')='array' then
   for j in 0..jsonb_array_length(item->'options')-1 loop
    opt:=item->'options'->j;
    if jsonb_typeof(opt->'label')='string' and btrim(opt->>'label')='' then candidate:=jsonb_set(candidate,array['items',i::text,'options',j::text,'label'],'"Draft"'); end if;
   end loop;
  end if;
 end loop;
 perform blindstats_collection.validate_definition(candidate);
end; $$;
-- Current draft bytes are released when replaced/discarded/published. Historical
-- research records are still cumulative. Hold the sponsor lock before refund.
create function blindstats_collection.refund_draft(p_study uuid,p_bytes bigint) returns void language plpgsql set search_path='' as $$
declare sponsor uuid;
begin
 if p_bytes<=0 then return; end if;
 select sponsor_id into sponsor from blindstats_membership.study_sponsorships where study_id=p_study;
 perform blindstats_membership.lock_account(sponsor);
 update blindstats_collection.usage set charged_bytes=charged_bytes-p_bytes where study_id=p_study and charged_bytes>=p_bytes;
 if not found then raise exception 'Collection accounting mismatch.'; end if;
end; $$;
create function public.collection_save_draft_v1(p_study_id uuid,p_instrument_id uuid,p_base_version integer,p_expected_revision integer,p_definition jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare d blindstats_collection.drafts%rowtype; latest integer; next_rev integer; bytes bigint;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if p_instrument_id is null or p_base_version is null or p_base_version<0 or p_expected_revision is null or p_expected_revision<0 then raise exception 'Invalid draft identity.'; end if;
 perform blindstats_collection.validate_draft(p_definition);
 select coalesce(max(version),0) into latest from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id;
 if latest<>p_base_version then raise exception 'Published version changed; open the latest version.'; end if;
 select * into d from blindstats_collection.drafts where study_id=p_study_id and instrument_id=p_instrument_id;
 if found then
  if d.base_version<>p_base_version then raise exception 'Draft base version changed.'; end if;
  if d.revision<>p_expected_revision then raise exception 'Draft changed; reopen the saved draft.'; end if;
  if d.definition=p_definition then return d.revision; end if;
  perform blindstats_collection.refund_draft(p_study_id,d.charged_bytes);
 elsif p_expected_revision<>0 then raise exception 'Draft no longer exists; reopen before saving.';
 end if;
 bytes:=1024+octet_length(p_definition::text);
 perform blindstats_collection.charge(p_study_id,p_definition);
 next_rev:=nextval('blindstats_collection.draft_revision_seq');
 insert into blindstats_collection.drafts(study_id,instrument_id,base_version,revision,definition,saved_by,charged_bytes) values(p_study_id,p_instrument_id,p_base_version,next_rev,p_definition,auth.uid(),bytes)
 on conflict(study_id,instrument_id) do update set revision=excluded.revision,definition=excluded.definition,saved_by=excluded.saved_by,saved_at=clock_timestamp(),charged_bytes=excluded.charged_bytes;
 return next_rev;
end; $$;
create function public.collection_list_drafts_v1(p_study_id uuid,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 if p_offset is null or p_offset<0 then raise exception 'Invalid offset.'; end if;
 select jsonb_agg(to_jsonb(q)) into result from (select instrument_id,base_version,revision,definition->>'title' as title from blindstats_collection.drafts where study_id=p_study_id order by instrument_id limit 51 offset p_offset) q;
 return coalesce(result,'[]'::jsonb);
end; $$;
create function public.collection_get_draft_v1(p_study_id uuid,p_instrument_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select to_jsonb(d) into result from blindstats_collection.drafts d where study_id=p_study_id and instrument_id=p_instrument_id;
 if not found then raise exception 'Draft not found.'; end if;
 return result;
end; $$;
create function public.collection_discard_draft_v1(p_study_id uuid,p_instrument_id uuid,p_expected_revision integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare d blindstats_collection.drafts%rowtype;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 select * into d from blindstats_collection.drafts where study_id=p_study_id and instrument_id=p_instrument_id;
 if not found then return true; end if;
 if d.revision is distinct from p_expected_revision then raise exception 'Draft changed; reopen before discarding.'; end if;
 perform blindstats_collection.refund_draft(p_study_id,d.charged_bytes);
 delete from blindstats_collection.drafts where study_id=p_study_id and instrument_id=p_instrument_id;
 return true;
end; $$;
create or replace function public.collection_publish_v1(p_study_id uuid,p_instrument_id uuid,p_expected_version integer,p_definition jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare latest integer; old_item jsonb; new_item jsonb; old_option jsonb; new_option jsonb;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if exists(select 1 from blindstats_collection.drafts where study_id=p_study_id and instrument_id=p_instrument_id) then raise exception 'Publish through the saved draft with its current revision.'; end if;
 if p_instrument_id is null or p_expected_version is null or p_expected_version<0 then raise exception 'Invalid instrument identity/version.'; end if;
 perform blindstats_collection.validate_definition(p_definition);
 select coalesce(max(version),0) into latest from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id;
 if latest<>p_expected_version then
  if latest=p_expected_version+1 and exists(select 1 from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=latest and definition=p_definition and published_by=auth.uid()) then return latest; end if;
  raise exception 'Instrument version changed; reload before publishing.';
 end if;
 -- Across all prior versions, a retained identifier cannot change type or
 -- associate an existing option ID/code with a different code/ID.
 for old_item,new_item in
  select o.value,n.value from blindstats_collection.instrument_versions v
  cross join lateral jsonb_array_elements(v.definition->'items') o
  join lateral jsonb_array_elements(p_definition->'items') n on n.value->>'id'=o.value->>'id'
  where v.study_id=p_study_id and v.instrument_id=p_instrument_id
 loop
  if old_item->>'type'<>new_item->>'type' then raise exception 'Use a new variable identifier for a changed item type.'; end if;
  for old_option,new_option in select o.value,n.value from jsonb_array_elements(coalesce(old_item->'options','[]'::jsonb)) o join jsonb_array_elements(coalesce(new_item->'options','[]'::jsonb)) n on o.value->>'id'=n.value->>'id' or o.value->'code'=n.value->'code' loop
   if old_option->>'id'<>new_option->>'id' or old_option->'code'<>new_option->'code' then raise exception 'Option identifiers and codes must retain their mapping.'; end if;
  end loop;
 end loop;
 perform blindstats_collection.charge(p_study_id,p_definition);
 insert into blindstats_collection.instrument_versions(study_id,instrument_id,version,definition,published_by) values(p_study_id,p_instrument_id,latest+1,p_definition,auth.uid());
 return latest+1;
end; $$;

-- Publish and consume the saved draft in one transaction. A stale editor may
-- not discard another investigator's changes. The original publication validator
-- still checks all historical identifier mappings and immutable versions.
create function public.collection_publish_draft_v1(p_study_id uuid,p_instrument_id uuid,p_expected_version integer,p_expected_revision integer,p_definition jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare d blindstats_collection.drafts%rowtype;
begin
 perform blindstats_collection.assert_access(p_study_id,true);
 if p_expected_revision is null or p_expected_revision<0 then raise exception 'Invalid draft revision.'; end if;
 select * into d from blindstats_collection.drafts where study_id=p_study_id and instrument_id=p_instrument_id;
 if found then
  if d.revision<>p_expected_revision or d.base_version is distinct from p_expected_version then raise exception 'Draft changed; reopen before publishing.'; end if;
  perform blindstats_collection.refund_draft(p_study_id,d.charged_bytes);
  delete from blindstats_collection.drafts where study_id=p_study_id and instrument_id=p_instrument_id;
 elsif p_expected_revision<>0 and not exists(select 1 from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=p_expected_version+1 and definition=p_definition and published_by=auth.uid()) then raise exception 'Draft no longer exists; reopen before publishing.';
 end if;
 return public.collection_publish_v1(p_study_id,p_instrument_id,p_expected_version,p_definition);
end; $$;

-- One consistent snapshot per version and optional occasion. Include all
-- scheduled tasks, even unrecorded, and pin each selected response revision.
-- Bounded before JSON aggregation; no private account identity in the export.
create function public.collection_export_v1(p_study_id uuid,p_instrument_id uuid,p_version integer,p_occasion_id uuid default null,p_research_prefix text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d jsonb; result jsonb; total bigint; bytes bigint;
begin
 perform blindstats_collection.assert_access(p_study_id,false);
 select definition into d from blindstats_collection.instrument_versions where study_id=p_study_id and instrument_id=p_instrument_id and version=p_version;
 if not found then raise exception 'Instrument version not found.'; end if;
 if p_research_prefix is not null and p_research_prefix !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$' then raise exception 'Invalid research identifier prefix.'; end if;
 if p_occasion_id is not null and not exists(select 1 from blindstats_collection.occasions where study_id=p_study_id and id=p_occasion_id) then raise exception 'Collection occasion not found.'; end if;
 -- Serialize against collection writes (also for archived reads), so count
 -- and snapshot cannot disagree under READ COMMITTED.
 perform 1 from public.studies where id=p_study_id for share;
 with export_rows as materialized (
 select t.id as task_id,u.research_id,u.unit_type,parent.research_id as parent_research_id,o.id as occasion_id,o.label as occasion,
 coalesce(r.revision,0) as revision,r.answers,r.recorded_at
 from blindstats_collection.tasks t join blindstats_collection.units u on (u.study_id,u.id)=(t.study_id,t.unit_id)
 left join blindstats_collection.units parent on (parent.study_id,parent.id)=(u.study_id,u.parent_id)
 join blindstats_collection.occasions o on (o.study_id,o.id)=(t.study_id,t.occasion_id)
 left join lateral (select revision,answers,recorded_at from blindstats_collection.responses r where r.study_id=t.study_id and r.task_id=t.id order by revision desc limit 1) r on true
 where t.study_id=p_study_id and t.instrument_id=p_instrument_id and t.instrument_version=p_version and (p_occasion_id is null or t.occasion_id=p_occasion_id) and (p_research_prefix is null or starts_with(u.research_id,p_research_prefix))
 order by u.research_id,o.label,t.id limit 1001
 ), sizes as (select count(*) as n,coalesce(sum(octet_length(to_jsonb(export_rows)::text)),0) as b from export_rows)
 select n,b,case when n<=1000 and b<=8388608 then (select jsonb_agg(to_jsonb(export_rows) order by research_id,occasion,task_id) from export_rows) end into total,bytes,result from sizes;
 if total>1000 or bytes>8388608 then raise exception 'Export exceeds 1,000 assessments or 8 MiB. Choose one collection occasion or a narrower research ID prefix.'; end if;
 return jsonb_build_object('schemaVersion',1,'study_id',p_study_id,'instrument_id',p_instrument_id,'instrument_version',p_version,'occasion_id',p_occasion_id,'research_prefix',p_research_prefix,'definition',d,'rows',coalesce(result,'[]'::jsonb),'exported_at',clock_timestamp());
end; $$;
create function public.get_my_collection_usage_v1() returns jsonb
language plpgsql security definer set search_path='' as $$
declare cap bigint; used bigint;
begin
 if auth.uid() is null or not exists(select 1 from blindstats_membership.accounts where user_id=auth.uid()) then raise exception using errcode='42501',message='Membership account required.'; end if;
 select byte_limit into cap from blindstats_collection.limits where plan_code=(blindstats_membership.effective_plan(auth.uid())).code;
 if cap is null then raise exception 'Collection allowance unavailable.'; end if;
 select coalesce(sum(u.charged_bytes),0) into used from blindstats_membership.study_sponsorships sp join blindstats_collection.usage u on u.study_id=sp.study_id where sp.sponsor_id=auth.uid();
 return jsonb_build_object('usedBytes',used,'limitBytes',cap);
end; $$;

alter table blindstats_collection.task_grants enable row level security;
alter table blindstats_collection.task_grant_events enable row level security;
alter table blindstats_collection.drafts enable row level security;
revoke all on all tables in schema blindstats_collection from public,anon,authenticated,service_role;
revoke all on all sequences in schema blindstats_collection from public,anon,authenticated,service_role;
revoke all on all functions in schema blindstats_collection from public,anon,authenticated,service_role;
do $$ declare f record; begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('collection_grant_task_v1','collection_revoke_task_v1','collection_task_grants_v1','collection_my_tasks_v1','collection_save_draft_v1','collection_list_drafts_v1','collection_get_draft_v1','collection_discard_draft_v1','collection_publish_draft_v1','collection_export_v1','get_my_collection_usage_v1') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  execute format('grant execute on function %s to authenticated',f.signature);
 end loop;
end; $$;
commit;
