-- v67. Serialize cooperating stage creators without changing earlier access.
begin;
set local lock_timeout = '5s';
create function public.start_blinding_stage_v67(p_study_id uuid, p_expected uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  seen uuid[];
  new_id uuid;
begin
  if auth.uid() is null or public.is_study_member(p_study_id) is not true
    or public.has_study_capability(p_study_id,'blinding.configure') is not true then
    raise exception using errcode='42501', message='Creation unavailable';
  end if;
  perform 1 from public.studies where id=p_study_id and lifecycle='active' for update;
  if not found or public.is_study_member(p_study_id) is not true
    or public.has_study_capability(p_study_id,'blinding.configure') is not true then
    raise exception using errcode='42501', message='Creation unavailable';
  end if;
  select array(select id from public.blinding_workflows where study_id=p_study_id order by id) into seen;
  if p_expected is null or seen is distinct from array(select x from unnest(p_expected) x order by x) then
    return null;
  end if;
  insert into public.blinding_workflows(study_id) values(p_study_id) returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.start_blinding_stage_v67(uuid,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.start_blinding_stage_v67(uuid,uuid[]) to authenticated;
-- No Study ID, session identity or fixture is used in this refusal check.
do $verify$
begin
  if has_function_privilege('anon','public.start_blinding_stage_v67(uuid,uuid[])','EXECUTE')
    or has_function_privilege('service_role','public.start_blinding_stage_v67(uuid,uuid[])','EXECUTE')
    or not has_function_privilege('authenticated','public.start_blinding_stage_v67(uuid,uuid[])','EXECUTE') then
    raise exception 'Unexpected stage function permissions';
  end if;
  if exists (
    select 1 from pg_catalog.pg_proc p
    cross join lateral pg_catalog.aclexplode(p.proacl) a
    where p.oid='public.start_blinding_stage_v67(uuid,uuid[])'::regprocedure
      and (pg_catalog.pg_get_userbyid(p.proowner) not in ('postgres','supabase_admin')
        or a.grantee not in (p.proowner,'authenticated'::regrole::oid)
        or (a.grantee='authenticated'::regrole::oid and a.is_grantable))
  ) then
    raise exception 'Unexpected owner or additional execution privileges';
  end if;
  if auth.uid() is not null then
    raise exception 'Expected a migration session without an application identity';
  end if;
  begin
    perform public.start_blinding_stage_v67(null::uuid, array[]::uuid[]);
    raise exception 'Expected an unauthenticated refusal';
  exception when insufficient_privilege then
    if sqlerrm <> 'Creation unavailable' then raise; end if;
  end;
end;
$verify$;
commit;
