-- v51 acceptance refinements. Existing v1 interfaces and published addresses remain compatible.
begin;
alter table blindstats_portfolio.publications add column suggested_tags jsonb not null default '[]'::jsonb check (jsonb_typeof(suggested_tags)='array' and jsonb_array_length(suggested_tags)<=50);

-- Study members can select colleagues by internal display name, without receiving account emails.
create function public.get_study_team_v1(p_study_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare can_add boolean; life text;
begin
 if auth.uid() is null or not public.is_study_member(p_study_id) then raise insufficient_privilege using message='Study unavailable'; end if;
 can_add:=public.has_study_capability(p_study_id,'membership.manage') and public.has_study_capability(p_study_id,'capability.manage');
 select lifecycle into life from public.studies where id=p_study_id;
 return jsonb_build_object('can_add',can_add and life='active','members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(pr.display_name),''),case when can_add then u.email end,'Study member '||left(m.user_id::text,8)),'manager',exists(select 1 from public.study_capabilities c where c.study_id=m.study_id and c.user_id=m.user_id and c.capability='disclosure.manage'),'email',case when can_add then u.email else null end) order by coalesce(pr.display_name,''),m.user_id) from public.study_memberships m join auth.users u on u.id=m.user_id left join public.profiles pr on pr.user_id=m.user_id where m.study_id=p_study_id),'[]'::jsonb));
end; $$;

create function public.add_study_member_v1(p_study_id uuid,p_email text) returns uuid
language plpgsql security definer set search_path='' as $$
declare target uuid; actor uuid:=auth.uid();
begin
 perform blindstats_portfolio.require_study(p_study_id,false,true);
 perform 1 from public.study_capabilities where study_id=p_study_id and user_id=actor and capability='membership.manage' for share;
 if not found then raise insufficient_privilege using message='Membership management required'; end if;
 perform 1 from public.study_capabilities where study_id=p_study_id and user_id=actor and capability='capability.manage' for share;
 if not found then raise insufficient_privilege using message='Capability management required'; end if;
 if char_length(btrim(coalesce(p_email,''))) not between 1 and 320 then raise invalid_parameter_value using message='Account email required'; end if;
 select id into target from auth.users where lower(email)=lower(btrim(p_email)) limit 1;
 if not found then raise invalid_parameter_value using message='No existing account found'; end if;
 insert into public.study_memberships(study_id,user_id,added_by) values(p_study_id,target,actor) on conflict do nothing;
 return target;
end; $$;

-- Generate from the explicitly public title, never from the private Study name or ID.
create function public.save_study_public_project_v2(p_study_id uuid,p_title text,p_description text,p_external_url text,p_is_public boolean,p_ack boolean) returns void
language plpgsql security definer set search_path='' as $$
declare address text; base text;
begin
 perform blindstats_portfolio.require_study(p_study_id,true,false);
 select slug into address from blindstats_portfolio.projects where study_id=p_study_id;
 if found then
  perform public.save_study_public_project_v1(p_study_id,address,p_title,p_description,p_external_url,p_is_public,p_ack);
  return;
 end if;
 base:=trim(both '-' from left(regexp_replace(lower(coalesce(p_title,'')),'[^a-z0-9]+','-','g'),47));
 if char_length(base)<3 or base in ('admin','api','new','edit','settings','blindstats') then base:='research-project'; end if;
 for attempt in 1..5 loop
  address:=case when attempt=1 then base else base||'-'||left(replace(gen_random_uuid()::text,'-',''),12) end;
  begin
   perform public.save_study_public_project_v1(p_study_id,address,p_title,p_description,p_external_url,p_is_public,p_ack);
   return;
  exception when unique_violation then
   if attempt=5 then raise; end if;
  end;
 end loop;
end; $$;

create function public.submit_study_publication_v2(p_study_id uuid,p_replaces_id uuid,p_title text,p_category text,p_description text,p_external_url text,p_ack boolean,p_suggested_tags jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; tag jsonb; target uuid; normalized jsonb:='[]'::jsonb; role_text text; seen uuid[]:='{}'::uuid[];
begin
 perform blindstats_portfolio.require_study(p_study_id,p_replaces_id is not null,true);
 if p_suggested_tags is null or jsonb_typeof(p_suggested_tags)<>'array' then raise invalid_parameter_value using message='Invalid contributor suggestions'; end if;
 if jsonb_array_length(p_suggested_tags)>50 then raise invalid_parameter_value using message='Too many contributors'; end if;
 for tag in select value from jsonb_array_elements(p_suggested_tags) loop
  if jsonb_typeof(tag)<>'object' or jsonb_typeof(tag->'user_id') is distinct from 'string' or jsonb_typeof(tag->'role') is distinct from 'string' then raise invalid_parameter_value using message='Invalid contributor suggestion'; end if;
  target:=(tag->>'user_id')::uuid; role_text:=btrim(tag->>'role');
  if char_length(role_text) not between 1 and 100 or role_text !~ '[^[:space:][:cntrl:]]' or target=any(seen) then raise invalid_parameter_value using message='Invalid or duplicate contributor'; end if;
  perform 1 from public.study_memberships where study_id=p_study_id and user_id=target for share;
  if not found then raise insufficient_privilege using message='Contributor is not a Study member'; end if;
  seen:=array_append(seen,target);
  normalized:=normalized||jsonb_build_array(jsonb_build_object('user_id',target,'role',role_text));
 end loop;
 result:=public.submit_study_publication_v1(p_study_id,p_replaces_id,p_title,p_category,p_description,p_external_url,p_ack,'');
 update blindstats_portfolio.publications set suggested_tags=normalized where id=result;
 return result;
end; $$;

-- Reuse the existing workspace's authorization and projection. Only add suggestions
-- for records already visible to this actor, and a Study-scoped member picker.
create function public.get_study_publication_workspace_v2(p_study_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w jsonb; items jsonb;
begin
 w:=public.get_study_publication_workspace_v1(p_study_id);
 select coalesce(jsonb_agg(e.value||jsonb_build_object('suggested_tags',p.suggested_tags) order by e.ordinality),'[]'::jsonb) into items
 from jsonb_array_elements(w->'publications') with ordinality e(value,ordinality)
 join blindstats_portfolio.publications p on p.id=(e.value->>'id')::uuid and p.study_id=p_study_id;
 w:=jsonb_set(w,'{publications}',items);
 if not (w->>'can_manage')::boolean and not (w->>'can_delegate')::boolean then
  w:=jsonb_set(w,'{members}',public.get_study_team_v1(p_study_id)->'members');
 end if;
 return w;
end; $$;
revoke all on function public.get_study_team_v1(uuid),public.add_study_member_v1(uuid,text),public.save_study_public_project_v2(uuid,text,text,text,boolean,boolean),public.submit_study_publication_v2(uuid,uuid,text,text,text,text,boolean,jsonb),public.get_study_publication_workspace_v2(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_study_team_v1(uuid),public.add_study_member_v1(uuid,text),public.save_study_public_project_v2(uuid,text,text,text,boolean,boolean),public.submit_study_publication_v2(uuid,uuid,text,text,text,text,boolean,jsonb),public.get_study_publication_workspace_v2(uuid) to authenticated;
commit;
