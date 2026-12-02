-- Study-scoped account labels for randomization permission management and disclosure.
-- No private allocation records or unrelated account directory access.
begin;
create function public.list_randomization_members_v1(p_study_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); manager boolean; releaser boolean;
begin
 manager:=blindstats_randomization.allowed(p_study_id,actor,'membership.manage') and blindstats_randomization.allowed(p_study_id,actor,'capability.manage');
 releaser:=blindstats_randomization.allowed(p_study_id,actor,'randomization.release');
 if not (manager or releaser) then raise exception using errcode='42501',message='Randomization member directory access denied.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('userId',m.user_id,'email',u.email,
 'canReveal',blindstats_randomization.allowed(p_study_id,m.user_id,'randomization.reveal'),
 'capabilities',case when manager then coalesce((select jsonb_agg(c.capability order by c.capability) from public.study_capabilities c where c.study_id=p_study_id and c.user_id=m.user_id and c.capability like 'randomization.%'),'[]'::jsonb) else '[]'::jsonb end) order by lower(u.email),m.user_id)
 from public.study_memberships m join auth.users u on u.id=m.user_id
 where m.study_id=p_study_id and (manager or blindstats_randomization.allowed(p_study_id,m.user_id,'randomization.reveal'))),'[]'::jsonb);
end; $$;
revoke all on function public.list_randomization_members_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_randomization_members_v1(uuid) to authenticated;
commit;
