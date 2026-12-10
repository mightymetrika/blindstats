-- v51 implementation 01: independently managed research profiles and portfolio.
-- Existing private account identity, membership and Study records remain private.
create schema blindstats_portfolio;
revoke all on schema blindstats_portfolio from public, anon, authenticated, service_role;

create function blindstats_portfolio.valid_link(value text)
returns boolean language sql immutable set search_path = '' as $$
  select value is null or (
    char_length(value) <= 500
    and value ~ '^https://[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+([/?#][^[:space:][:cntrl:]]*)?$'
    and strpos(value, chr(92)) = 0
    and value !~ '[[:space:][:cntrl:]]'
  );
$$;
revoke all on function blindstats_portfolio.valid_link(text) from public, anon, authenticated, service_role;

create table blindstats_portfolio.research_profiles (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  username text unique,
  public_name text not null default '' check (char_length(public_name) <= 100),
  headline text not null default '' check (char_length(headline) <= 160),
  affiliation text not null default '' check (char_length(affiliation) <= 160),
  biography text not null default '' check (char_length(biography) <= 2000),
  website text check (blindstats_portfolio.valid_link(website)),
  orcid text check (blindstats_portfolio.valid_link(orcid) and (orcid is null or orcid ~ '^https://orcid\.org/[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$')),
  github text check (blindstats_portfolio.valid_link(github) and (github is null or github ~ '^https://github\.com/[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/?$')),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (username is null or (username ~ '^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$' and username not in ('admin','api','settings','login','logout','new','edit','me','account','support','blindstats'))),
  check (not is_public or (username is not null and public_name ~ '[^[:space:][:cntrl:]]'))
);
create table blindstats_portfolio.personal_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references blindstats_portfolio.research_profiles(user_id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200 and title ~ '[^[:space:][:cntrl:]]'),
  category text not null check (category in ('publication','software','methodology','instrument','visualization','project','other')),
  description text not null default '' check (char_length(description) <= 2000),
  external_url text check (blindstats_portfolio.valid_link(external_url)),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index personal_items_owner_idx on blindstats_portfolio.personal_items(user_id, created_at desc, id);
alter table blindstats_portfolio.research_profiles enable row level security;
alter table blindstats_portfolio.personal_items enable row level security;
revoke all on all tables in schema blindstats_portfolio from public, anon, authenticated, service_role;

-- The owner-only read includes private account display name, but never uses it
-- as the public name implicitly. No profile row is created merely by visiting.
create function public.get_my_research_profile_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result jsonb;
begin
  if actor is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  select jsonb_build_object(
    'display_name', coalesce(a.display_name, ''),
    'username', p.username, 'public_name', coalesce(p.public_name,''),
    'headline', coalesce(p.headline,''), 'affiliation', coalesce(p.affiliation,''),
    'biography', coalesce(p.biography,''), 'website', p.website, 'orcid', p.orcid, 'github', p.github,
    'is_public', coalesce(p.is_public,false),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'title',i.title,'category',i.category,
      'description',i.description,'external_url',i.external_url,'is_public',i.is_public) order by i.created_at desc,i.id)
      from blindstats_portfolio.personal_items i where i.user_id=actor), '[]'::jsonb)
  ) into result from public.profiles a left join blindstats_portfolio.research_profiles p on p.user_id=a.user_id
  where a.user_id=actor;
  if result is null then raise insufficient_privilege using message='Account profile unavailable'; end if;
  return result;
end; $$;

create function public.save_my_research_profile_v1(
  p_display_name text, p_username text, p_public_name text, p_headline text,
  p_affiliation text, p_biography text, p_website text, p_orcid text, p_github text, p_is_public boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); old_username text; new_username text := nullif(lower(btrim(p_username)), '');
begin
  if actor is null then raise insufficient_privilege using message='Authentication required'; end if;
  -- Serialize with account/profile creation and concurrent username choices.
  perform 1 from public.profiles where user_id=actor for update;
  if not found then raise insufficient_privilege using message='Account profile unavailable'; end if;
  select username into old_username from blindstats_portfolio.research_profiles where user_id=actor;
  if old_username is not null and old_username is distinct from new_username then
    raise exception using errcode='22023',message='Username cannot be changed';
  end if;
  if p_is_public is null then raise exception using errcode='22023',message='Visibility required'; end if;
  update public.profiles set display_name=nullif(btrim(p_display_name),'') where user_id=actor;
  insert into blindstats_portfolio.research_profiles (user_id,username,public_name,headline,affiliation,biography,website,orcid,github,is_public)
  values (actor,new_username,coalesce(btrim(p_public_name),''),coalesce(btrim(p_headline),''),coalesce(btrim(p_affiliation),''),
    coalesce(btrim(p_biography),''),nullif(btrim(p_website),''),nullif(btrim(p_orcid),''),nullif(btrim(p_github),''),p_is_public)
  on conflict (user_id) do update set username=excluded.username,public_name=excluded.public_name,
    headline=excluded.headline,affiliation=excluded.affiliation,biography=excluded.biography,website=excluded.website,
    orcid=excluded.orcid,github=excluded.github,is_public=excluded.is_public,updated_at=now();
end; $$;

create function public.save_my_portfolio_item_v1(
  p_id uuid, p_title text, p_category text, p_description text, p_external_url text, p_is_public boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result uuid;
begin
  if actor is null then raise insufficient_privilege using message='Authentication required'; end if;
  -- Serialize per account (same lock order as profile saves), and lazily create
  -- a private profile for users adding independent work before choosing a name.
  perform 1 from public.profiles where user_id=actor for update;
  if not found then raise insufficient_privilege using message='Account profile unavailable'; end if;
  insert into blindstats_portfolio.research_profiles(user_id) values(actor) on conflict (user_id) do nothing;
  if p_id is null then
    if (select count(*) from blindstats_portfolio.personal_items where user_id=actor) >= 50 then
      raise exception using errcode='22023',message='Portfolio item limit reached';
    end if;
    insert into blindstats_portfolio.personal_items(user_id,title,category,description,external_url,is_public)
      values(actor,btrim(p_title),p_category,coalesce(btrim(p_description),''),nullif(btrim(p_external_url),''),p_is_public)
      returning id into result;
  else
    update blindstats_portfolio.personal_items set title=btrim(p_title),category=p_category,
      description=coalesce(btrim(p_description),''),external_url=nullif(btrim(p_external_url),''),is_public=p_is_public,updated_at=now()
      where id=p_id and user_id=actor returning id into result;
    if not found then raise insufficient_privilege using message='Portfolio item unavailable'; end if;
  end if;
  return result;
end; $$;

create function public.delete_my_portfolio_item_v1(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege using message='Authentication required'; end if;
  delete from blindstats_portfolio.personal_items where id=p_id and user_id=auth.uid();
  if not found then raise insufficient_privilege using message='Portfolio item unavailable'; end if;
end; $$;

-- Identical projection for signed-in and signed-out callers. No UUIDs, private
-- account names, timestamps, membership, Study data or hidden items are returned.
create function public.get_public_research_profile_v1(p_username text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username',p.username,'public_name',p.public_name,'headline',p.headline,
    'affiliation',p.affiliation,'biography',p.biography,'website',p.website,'orcid',p.orcid,'github',p.github,
    'items',coalesce((select jsonb_agg(jsonb_build_object('title',i.title,'category',i.category,
      'description',i.description,'external_url',i.external_url) order by i.created_at desc,i.id)
      from blindstats_portfolio.personal_items i where i.user_id=p.user_id and i.is_public),'[]'::jsonb))
  from blindstats_portfolio.research_profiles p where p.username=lower(p_username) and p.is_public;
$$;

revoke all on function public.get_my_research_profile_v1() from public, anon, authenticated, service_role;
revoke all on function public.save_my_research_profile_v1(text,text,text,text,text,text,text,text,text,boolean) from public, anon, authenticated, service_role;
revoke all on function public.save_my_portfolio_item_v1(uuid,text,text,text,text,boolean) from public, anon, authenticated, service_role;
revoke all on function public.delete_my_portfolio_item_v1(uuid) from public, anon, authenticated, service_role;
revoke all on function public.get_public_research_profile_v1(text) from public, anon, authenticated, service_role;
grant execute on function public.get_my_research_profile_v1() to authenticated;
grant execute on function public.save_my_research_profile_v1(text,text,text,text,text,text,text,text,text,boolean) to authenticated;
grant execute on function public.save_my_portfolio_item_v1(uuid,text,text,text,text,boolean) to authenticated;
grant execute on function public.delete_my_portfolio_item_v1(uuid) to authenticated;
grant execute on function public.get_public_research_profile_v1(text) to anon, authenticated;
