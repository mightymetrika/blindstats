-- v48 Study card status only: no plan, history, allocations or internal state.
begin;
create function public.get_randomization_activation_status_v1(p_study_id uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not (
    (blindstats_randomization.allowed(p_study_id,actor,'membership.manage') and
     blindstats_randomization.allowed(p_study_id,actor,'capability.manage')) or
    blindstats_randomization.allowed(p_study_id,actor,'randomization.configure') or
    blindstats_randomization.allowed(p_study_id,actor,'randomization.assign') or
    blindstats_randomization.allowed(p_study_id,actor,'randomization.release') or
    blindstats_randomization.allowed(p_study_id,actor,'randomization.reveal') or
    blindstats_randomization.allowed(p_study_id,actor,'randomization.review')
  ) then
    raise exception using errcode='42501',message='Randomization access denied.';
  end if;
  return exists(select 1 from blindstats_randomization.workflows w where w.study_id=p_study_id);
end; $$;
revoke all on function public.get_randomization_activation_status_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_randomization_activation_status_v1(uuid) to authenticated;
commit;
