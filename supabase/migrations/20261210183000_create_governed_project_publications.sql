-- v51 implementation 02. Private Study records are never projected to public pages.
begin;
alter table public.study_capabilities drop constraint study_capabilities_value_valid;
alter table public.study_capabilities add constraint study_capabilities_value_valid check (capability in (
 'study.manage','membership.manage','capability.manage','blinding.configure','blinding.create',
 'analysis.lock','unblinding.request','unblinding.authorize','unblinded.receive','audit.view',
 'randomization.configure','randomization.assign','randomization.release','randomization.reveal','randomization.review','collection.enter','disclosure.manage'));
-- Existing Study managers who can grant capabilities may establish disclosure authority.
-- Initially grant it to existing Study managers with capability-management authority.
insert into public.study_capabilities(study_id,user_id,capability,granted_by)
select c.study_id,c.user_id,'disclosure.manage',null from public.study_capabilities c
where c.capability='study.manage' and exists(select 1 from public.study_capabilities d where d.study_id=c.study_id and d.user_id=c.user_id and d.capability='capability.manage')
on conflict do nothing;
create function blindstats_portfolio.bootstrap_disclosure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.study_capabilities(study_id,user_id,capability,granted_by) values(new.id,new.created_by,'disclosure.manage',new.created_by) on conflict do nothing;
 return new;
end; $$;
-- AFTER INSERT triggers run alphabetically; existing on_study_created establishes membership first.
create trigger z_portfolio_study_created after insert on public.studies for each row execute function blindstats_portfolio.bootstrap_disclosure();

create table blindstats_portfolio.projects (
 study_id uuid primary key references public.studies(id) on delete cascade,
 slug text not null unique check(slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$' and slug not in ('admin','api','new','edit','settings','blindstats')),
 title text not null check(char_length(btrim(title)) between 1 and 200 and title ~ '[^[:space:][:cntrl:]]'),
 description text not null default '' check(char_length(description)<=2000),
 external_url text check(blindstats_portfolio.valid_link(external_url)),
 is_public boolean not null default false,
 updated_at timestamptz not null default clock_timestamp()
);
create table blindstats_portfolio.publications (
 id uuid primary key default gen_random_uuid(),
 study_id uuid not null references blindstats_portfolio.projects(study_id) on delete cascade,
 public_id uuid not null default gen_random_uuid(),
 version integer not null default 1 check(version>0),
 replaces_id uuid,
 title text not null check(char_length(btrim(title)) between 1 and 200 and title ~ '[^[:space:][:cntrl:]]'),
 category text not null check(category in ('publication','software','methodology','instrument','visualization','project','receipt','analysis_lock','dataset','other')),
 description text not null default '' check(char_length(description)<=2000),
 external_url text check(blindstats_portfolio.valid_link(external_url)),
 proposed_attribution text not null default '' check(char_length(proposed_attribution)<=1000),
 submitted_by uuid references auth.users(id) on delete set null,
 submitted_at timestamptz not null default clock_timestamp(),
 status text not null default 'pending' check(status in ('pending','approved','rejected','withdrawn','revoked','superseded')),
 release_at timestamptz check(release_at is null or (isfinite(release_at) and release_at >= '0001-01-01 00:00:00+00'::timestamptz and release_at < '10000-01-01 00:00:00+00'::timestamptz)),
 decided_by uuid references auth.users(id) on delete set null,
 decided_at timestamptz,
 unique(study_id,id), unique(public_id,version),
 foreign key(study_id,replaces_id) references blindstats_portfolio.publications(study_id,id),
 check((version=1 and replaces_id is null) or (version>1 and replaces_id is not null)),
 check(status not in ('approved','revoked','superseded') or release_at is not null)
);
create unique index portfolio_one_approved_version on blindstats_portfolio.publications(public_id) where status='approved';
create unique index portfolio_one_pending_revision on blindstats_portfolio.publications(public_id) where status='pending' and replaces_id is not null;
create index portfolio_publications_study_idx on blindstats_portfolio.publications(study_id,status,submitted_at desc);
create table blindstats_portfolio.attributions (
 publication_id uuid not null references blindstats_portfolio.publications(id) on delete cascade,
 user_id uuid not null references public.profiles(user_id) on delete cascade,
 role text not null check(char_length(btrim(role)) between 1 and 100 and role ~ '[^[:space:][:cntrl:]]'),
 consent boolean not null default false,
 include_on_profile boolean not null default false,
 primary key(publication_id,user_id), check(not include_on_profile or consent)
);
create index portfolio_attributions_owner_idx on blindstats_portfolio.attributions(user_id,publication_id);
create table blindstats_portfolio.disclosure_events (
 id bigint generated always as identity primary key,
 study_id uuid not null references blindstats_portfolio.projects(study_id) on delete cascade,
 publication_id uuid,
 actor_id uuid,
 action text not null,
 detail jsonb not null default '{}'::jsonb,
 occurred_at timestamptz not null default clock_timestamp()
);
alter table blindstats_portfolio.projects enable row level security;
alter table blindstats_portfolio.publications enable row level security;
alter table blindstats_portfolio.attributions enable row level security;
alter table blindstats_portfolio.disclosure_events enable row level security;
revoke all on all tables in schema blindstats_portfolio from public,anon,authenticated,service_role;
revoke all on all sequences in schema blindstats_portfolio from public,anon,authenticated,service_role;

-- Locks serialize project decisions and serialize with existing Study lifecycle and capability changes.
create function blindstats_portfolio.require_study(p_study uuid,p_manager boolean,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare life text; actor uuid:=auth.uid();
begin
 if actor is null then raise insufficient_privilege using message='Authentication required'; end if;
 select lifecycle into life from public.studies where id=p_study for update;
 if not found then raise insufficient_privilege using message='Study unavailable'; end if;
 perform 1 from public.study_memberships where study_id=p_study and user_id=actor for share;
 if not found then raise insufficient_privilege using message='Study unavailable'; end if;
 if p_manager then
  perform 1 from public.study_capabilities where study_id=p_study and user_id=actor and capability='disclosure.manage' for share;
  if not found then raise insufficient_privilege using message='Disclosure authority required'; end if;
 end if;
 if p_active and life<>'active' then raise exception using errcode='22023',message='Study is archived'; end if;
end; $$;
create function blindstats_portfolio.log_event(p_study uuid,p_publication uuid,p_action text,p_detail jsonb default '{}'::jsonb) returns void
language sql security definer set search_path='' as $$
 insert into blindstats_portfolio.disclosure_events(study_id,publication_id,actor_id,action,detail) values(p_study,p_publication,auth.uid(),p_action,p_detail);
$$;

-- Audit direct capability changes too (existing capability managers retain their RLS API).
create function blindstats_portfolio.audit_disclosure_capability() returns trigger
language plpgsql security definer set search_path='' as $$
declare sid uuid; uid uuid; granted boolean;
begin
 if TG_OP='INSERT' then sid:=new.study_id;uid:=new.user_id;granted:=true;
 else sid:=old.study_id;uid:=old.user_id;granted:=false; end if;
 if exists(select 1 from blindstats_portfolio.projects where study_id=sid) then
  perform blindstats_portfolio.log_event(sid,null,'manager_changed',jsonb_build_object('user_id',uid,'grant',granted));
 end if;
 return null;
end; $$;
create trigger portfolio_disclosure_granted after insert on public.study_capabilities for each row when (new.capability='disclosure.manage') execute function blindstats_portfolio.audit_disclosure_capability();
create trigger portfolio_disclosure_revoked after delete on public.study_capabilities for each row when (old.capability='disclosure.manage') execute function blindstats_portfolio.audit_disclosure_capability();

create function public.save_study_public_project_v1(p_study_id uuid,p_slug text,p_title text,p_description text,p_external_url text,p_is_public boolean,p_ack boolean) returns void
language plpgsql security definer set search_path='' as $$
declare old blindstats_portfolio.projects%rowtype;
begin
 perform blindstats_portfolio.require_study(p_study_id,true,false);
 select * into old from blindstats_portfolio.projects where study_id=p_study_id;
 if p_ack is distinct from true then raise exception using errcode='22023',message='Publication acknowledgment required'; end if;
 if old.slug is not null and old.slug is distinct from lower(btrim(p_slug)) then raise exception using errcode='22023',message='Project address is permanent'; end if;
 if (select lifecycle from public.studies where id=p_study_id)='archived' and (old.slug is null or p_is_public is distinct from false or p_title is distinct from old.title or coalesce(p_description,'') is distinct from old.description or nullif(p_external_url,'') is distinct from old.external_url) then
  raise exception using errcode='22023',message='Archived Study can only hide its public project';
 end if;
 insert into blindstats_portfolio.projects(study_id,slug,title,description,external_url,is_public)
 values(p_study_id,lower(btrim(p_slug)),btrim(p_title),coalesce(btrim(p_description),''),nullif(btrim(p_external_url),''),p_is_public)
 on conflict(study_id) do update set title=excluded.title,description=excluded.description,external_url=excluded.external_url,is_public=excluded.is_public,updated_at=clock_timestamp();
 perform blindstats_portfolio.log_event(p_study_id,null,'project_saved',jsonb_build_object('slug',lower(btrim(p_slug)),'title',btrim(p_title),'description',coalesce(btrim(p_description),''),'external_url',nullif(btrim(p_external_url),''),'is_public',p_is_public));
end; $$;

-- Capability managers may explicitly grant/revoke this one capability; no other role is changed.
create function public.set_study_disclosure_manager_v1(p_study_id uuid,p_user_id uuid,p_grant boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform blindstats_portfolio.require_study(p_study_id,false,false);
 perform 1 from public.study_capabilities where study_id=p_study_id and user_id=auth.uid() and capability='capability.manage' for share;
 if not found then raise insufficient_privilege using message='Capability management required'; end if;
 perform 1 from public.study_memberships where study_id=p_study_id and user_id=p_user_id for share;
 if not found or p_grant is null then raise insufficient_privilege using message='Study member unavailable'; end if;
 if p_grant then
  insert into public.study_capabilities(study_id,user_id,capability,granted_by) values(p_study_id,p_user_id,'disclosure.manage',auth.uid()) on conflict do nothing;
 else
  delete from public.study_capabilities where study_id=p_study_id and user_id=p_user_id and capability='disclosure.manage';
 end if;
end; $$;

create function public.submit_study_publication_v1(p_study_id uuid,p_replaces_id uuid,p_title text,p_category text,p_description text,p_external_url text,p_ack boolean,p_proposed_attribution text default '') returns uuid
language plpgsql security definer set search_path='' as $$
declare prior blindstats_portfolio.publications%rowtype; result uuid; next_version integer;
begin
 perform blindstats_portfolio.require_study(p_study_id,p_replaces_id is not null,true);
 if p_ack is distinct from true then raise exception using errcode='22023',message='Submission acknowledgment required'; end if;
 if not exists(select 1 from blindstats_portfolio.projects where study_id=p_study_id) then raise exception using errcode='22023',message='Project not configured'; end if;
 -- A bounded initial publication history, shared across membership tiers.
 if (select count(*) from blindstats_portfolio.publications where study_id=p_study_id)>=200 then raise exception using errcode='22023',message='Project publication history limit reached'; end if;
 if p_replaces_id is not null then
  select * into prior from blindstats_portfolio.publications where study_id=p_study_id and id=p_replaces_id and status in ('approved','revoked');
  if not found or exists(select 1 from blindstats_portfolio.publications where public_id=prior.public_id and (status='approved' and id<>prior.id or status='revoked' and version>prior.version)) then raise exception using errcode='22023',message='Version unavailable'; end if;
  select max(version)+1 into next_version from blindstats_portfolio.publications where public_id=prior.public_id;
  insert into blindstats_portfolio.publications(study_id,public_id,version,replaces_id,title,category,description,external_url,proposed_attribution,submitted_by)
   values(p_study_id,prior.public_id,next_version,prior.id,btrim(p_title),p_category,coalesce(btrim(p_description),''),nullif(btrim(p_external_url),''),coalesce(btrim(p_proposed_attribution),''),auth.uid()) returning id into result;
 else
  insert into blindstats_portfolio.publications(study_id,title,category,description,external_url,proposed_attribution,submitted_by)
   values(p_study_id,btrim(p_title),p_category,coalesce(btrim(p_description),''),nullif(btrim(p_external_url),''),coalesce(btrim(p_proposed_attribution),''),auth.uid()) returning id into result;
 end if;
 perform blindstats_portfolio.log_event(p_study_id,result,'submitted');
 return result;
end; $$;

create function public.decide_study_publication_v1(p_study_id uuid,p_id uuid,p_decision text,p_release_at timestamptz,p_tags jsonb,p_ack boolean) returns void
language plpgsql security definer set search_path='' as $$
declare pub blindstats_portfolio.publications%rowtype; tag jsonb; tagged uuid; tag_role text;
begin
 if p_decision is null or p_decision not in ('approve','reject','withdraw','revoke') then raise exception using errcode='22023',message='Invalid decision'; end if;
 perform blindstats_portfolio.require_study(p_study_id,p_decision<>'withdraw',p_decision='approve');
 select * into pub from blindstats_portfolio.publications where study_id=p_study_id and id=p_id for update;
 if not found then raise insufficient_privilege using message='Publication unavailable'; end if;
 if p_decision='withdraw' and (pub.submitted_by is distinct from auth.uid() or pub.status<>'pending') then raise insufficient_privilege using message='Submission unavailable'; end if;
 if p_decision in ('approve','reject') and pub.status<>'pending' or p_decision='revoke' and pub.status<>'approved' then raise exception using errcode='22023',message='Publication state changed'; end if;
 if p_decision='approve' then
  if p_ack is distinct from true or jsonb_typeof(p_tags) is distinct from 'array' then raise exception using errcode='22023',message='Approval acknowledgment and tag list required'; end if;
  if jsonb_array_length(p_tags)>50 then raise exception using errcode='22023',message='At most 50 contributors per publication'; end if;
  if pub.replaces_id is not null then
   if exists(select 1 from blindstats_portfolio.publications where public_id=pub.public_id and status='approved' and id<>pub.replaces_id) then raise exception using errcode='22023',message='Another version is current'; end if;
   update blindstats_portfolio.publications set status='superseded' where id=pub.replaces_id and status='approved';
  end if;
  for tag in select value from jsonb_array_elements(p_tags) loop
   tagged:=(tag->>'user_id')::uuid; tag_role:=btrim(tag->>'role');
   perform 1 from public.study_memberships where study_id=p_study_id and user_id=tagged for share;
   if not found then raise insufficient_privilege using message='Contributor must be a current Study member'; end if;
   insert into blindstats_portfolio.attributions(publication_id,user_id,role) values(p_id,tagged,tag_role);
  end loop;
  update blindstats_portfolio.publications set status='approved',release_at=coalesce(p_release_at,now()),decided_by=auth.uid(),decided_at=clock_timestamp() where id=p_id;
  perform blindstats_portfolio.log_event(p_study_id,p_id,'approved',jsonb_build_object('release_at',(select release_at from blindstats_portfolio.publications where id=p_id),'tags',p_tags));
 else
  update blindstats_portfolio.publications set status=case p_decision when 'reject' then 'rejected' when 'withdraw' then 'withdrawn' else 'revoked' end,decided_by=auth.uid(),decided_at=clock_timestamp() where id=p_id;
  perform blindstats_portfolio.log_event(p_study_id,p_id,p_decision);
 end if;
end; $$;

-- A contributor retains control after leaving the Study. No private Study access is granted.
create function public.set_my_publication_attribution_v1(p_id uuid,p_consent boolean,p_include boolean) returns void
language plpgsql security definer set search_path='' as $$
declare pub blindstats_portfolio.publications%rowtype;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Authentication required'; end if;
 if p_consent is null or p_include is null or (p_include and not p_consent) then raise exception using errcode='22023',message='Profile inclusion requires attribution consent'; end if;
 select p.* into pub from blindstats_portfolio.publications p join blindstats_portfolio.attributions a on a.publication_id=p.id where p.id=p_id and a.user_id=auth.uid() for share of p;
 if not found then raise insufficient_privilege using message='Attribution unavailable'; end if;
 if pub.status<>'approved' and (p_consent or p_include) then raise exception using errcode='22023',message='Publication no longer approved'; end if;
 update blindstats_portfolio.attributions set consent=p_consent,include_on_profile=p_include where publication_id=p_id and user_id=auth.uid();
 perform blindstats_portfolio.log_event(pub.study_id,p_id,'attribution_changed',jsonb_build_object('consent',p_consent,'include_on_profile',p_include));
end; $$;

-- Member view: only the member's own submissions and minimal project status.
-- Managers see the review queue, contributor selections and decision history.
create function public.get_study_publication_workspace_v1(p_study_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); manager boolean; delegator boolean; life text;
begin
 if actor is null or not public.is_study_member(p_study_id) then raise insufficient_privilege using message='Study unavailable'; end if;
 manager:=public.has_study_capability(p_study_id,'disclosure.manage'); delegator:=public.has_study_capability(p_study_id,'capability.manage');
 select lifecycle into life from public.studies where id=p_study_id;
 return jsonb_build_object('can_manage',manager,'can_delegate',delegator,'lifecycle',life,
 'project',(select case when manager then jsonb_build_object('slug',p.slug,'title',p.title,'description',p.description,'external_url',p.external_url,'is_public',p.is_public) else jsonb_build_object('slug',case when p.is_public then p.slug else null end,'is_public',p.is_public) end from blindstats_portfolio.projects p where p.study_id=p_study_id),
 'members',case when manager or delegator then coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',case when nullif(pr.display_name,'') is not null and u.email is not null then pr.display_name||' ('||u.email||')' else coalesce(nullif(pr.display_name,''),u.email,m.user_id::text) end,'manager',exists(select 1 from public.study_capabilities c where c.study_id=m.study_id and c.user_id=m.user_id and c.capability='disclosure.manage')) order by coalesce(pr.display_name,u.email),m.user_id) from public.study_memberships m join auth.users u on u.id=m.user_id left join public.profiles pr on pr.user_id=m.user_id where m.study_id=p_study_id),'[]'::jsonb) else '[]'::jsonb end,
 'publications',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'category',p.category,'description',p.description,'external_url',p.external_url,'version',p.version,'status',p.status,'release_at',p.release_at,'own',p.submitted_by=actor,'proposed_attribution',p.proposed_attribution,'submitter',case when manager then coalesce(nullif(pr.display_name,''),u.email,'Former account') else null end,'tags',case when manager then coalesce((select jsonb_agg(jsonb_build_object('user_id',a.user_id,'role',a.role,'consent',a.consent,'include_on_profile',a.include_on_profile) order by a.user_id) from blindstats_portfolio.attributions a where a.publication_id=p.id),'[]'::jsonb) else '[]'::jsonb end) order by p.submitted_at desc,p.id) from blindstats_portfolio.publications p left join public.profiles pr on pr.user_id=p.submitted_by left join auth.users u on u.id=p.submitted_by where p.study_id=p_study_id and (manager or p.submitted_by=actor)),'[]'::jsonb));
end; $$;

-- Public identifiers and approved snapshots only. No account/Study IDs or draft fields.
create function public.get_public_research_project_v1(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('slug',j.slug,'title',j.title,'description',j.description,'external_url',j.external_url,
 'publications',coalesce((select jsonb_agg(jsonb_build_object('public_id',p.public_id,'version',p.version,'title',p.title,'category',p.category,'description',p.description,'external_url',p.external_url,
 'contributors',coalesce((select jsonb_agg(jsonb_build_object('username',r.username,'public_name',r.public_name,'role',a.role) order by r.username) from blindstats_portfolio.attributions a join blindstats_portfolio.research_profiles r on r.user_id=a.user_id where a.publication_id=p.id and a.consent and r.is_public),'[]'::jsonb)) order by p.release_at desc,p.public_id) from blindstats_portfolio.publications p where p.study_id=j.study_id and p.status='approved' and p.release_at<=now()),'[]'::jsonb))
 from blindstats_portfolio.projects j where j.slug=lower(p_slug) and j.is_public;
$$;
create function public.get_public_research_contributions_v1(p_username text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('project_slug',j.slug,'project_title',j.title,'public_id',p.public_id,'version',p.version,'title',p.title,'category',p.category,'description',p.description,'external_url',p.external_url,'role',a.role) order by p.release_at desc,p.public_id),'[]'::jsonb)
 from blindstats_portfolio.research_profiles r join blindstats_portfolio.attributions a on a.user_id=r.user_id join blindstats_portfolio.publications p on p.id=a.publication_id join blindstats_portfolio.projects j on j.study_id=p.study_id
 where r.username=lower(p_username) and r.is_public and a.consent and a.include_on_profile and j.is_public and p.status='approved' and p.release_at<=now();
$$;
create function public.get_my_research_attributions_v1() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege using message='Authentication required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'project_title',j.title,'project_slug',case when j.is_public then j.slug else null end,'public_id',p.public_id,'title',p.title,'category',p.category,'description',p.description,'external_url',p.external_url,'version',p.version,'role',a.role,'consent',a.consent,'include_on_profile',a.include_on_profile,'status',p.status,'release_at',p.release_at,'project_public',j.is_public,'released',p.release_at<=now()) order by p.submitted_at desc,p.id) from blindstats_portfolio.attributions a join blindstats_portfolio.publications p on p.id=a.publication_id join blindstats_portfolio.projects j on j.study_id=p.study_id where a.user_id=auth.uid()),'[]'::jsonb);
end; $$;

-- Explicit grants, including default-function privilege removal.
revoke all on function blindstats_portfolio.audit_disclosure_capability() from public,anon,authenticated,service_role;
revoke all on function blindstats_portfolio.bootstrap_disclosure() from public,anon,authenticated,service_role;
revoke all on function blindstats_portfolio.require_study(uuid,boolean,boolean) from public,anon,authenticated,service_role;
revoke all on function blindstats_portfolio.log_event(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.save_study_public_project_v1(uuid,text,text,text,text,boolean,boolean),public.set_study_disclosure_manager_v1(uuid,uuid,boolean),public.submit_study_publication_v1(uuid,uuid,text,text,text,text,boolean,text),public.decide_study_publication_v1(uuid,uuid,text,timestamptz,jsonb,boolean),public.set_my_publication_attribution_v1(uuid,boolean,boolean),public.get_study_publication_workspace_v1(uuid),public.get_my_research_attributions_v1(),public.get_public_research_project_v1(text),public.get_public_research_contributions_v1(text) from public,anon,authenticated,service_role;
grant execute on function public.save_study_public_project_v1(uuid,text,text,text,text,boolean,boolean),public.set_study_disclosure_manager_v1(uuid,uuid,boolean),public.submit_study_publication_v1(uuid,uuid,text,text,text,text,boolean,text),public.decide_study_publication_v1(uuid,uuid,text,timestamptz,jsonb,boolean),public.set_my_publication_attribution_v1(uuid,boolean,boolean),public.get_study_publication_workspace_v1(uuid),public.get_my_research_attributions_v1() to authenticated;
grant execute on function public.get_public_research_project_v1(text),public.get_public_research_contributions_v1(text) to anon,authenticated;
commit;
