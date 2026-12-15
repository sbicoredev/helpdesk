-- Companies and who belongs to them. Nobody writes these tables directly: a
-- company is created and deleted by the functions below, which check the
-- caller themselves. See docs/architecture/database-security.md.

-- 1. Who is calling, as a member --------------------------------------------
-- Both return null for a revoked, expired or banned session, so every policy
-- built on them fails closed together with current_session_is_active().
create function private.current_org_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id
  from app.memberships m
  where m.user_id = auth.uid() and private.current_session_is_active()
$$;

create function private.current_org_role()
returns text language sql stable security definer set search_path = '' as $$
  select m.role
  from app.memberships m
  where m.user_id = auth.uid() and private.current_session_is_active()
$$;

-- 2. Create and delete a company --------------------------------------------
-- The errors carry the constraint a unique violation would have named, so the
-- server can tell "slug taken" from "already in a company".
create function private.create_workspace(p_name text, p_slug text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid;
begin
  if not private.current_session_is_active() then
    raise exception 'not signed in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then
    raise exception 'verify your email first' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from app.memberships m where m.user_id = auth.uid()) then
    raise exception 'already in a workspace'
      using errcode = 'unique_violation', constraint = 'memberships_pkey';
  end if;
  insert into app.organizations (name, slug) values (p_name, p_slug)
  returning id into org_id;
  insert into app.memberships (user_id, organization_id, role)
  values (auth.uid(), org_id, 'owner');
  return org_id;
end $$;

create function private.delete_workspace()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.current_org_role() is distinct from 'owner' then
    raise exception 'owner only' using errcode = 'insufficient_privilege';
  end if;
  delete from app.organizations where id = private.current_org_id();
end $$;

-- A company never loses its owner by accident. Deleting an account cascades to
-- its membership, so without this an owner's account deletion would leave an
-- ownerless company behind. When the company itself is being deleted its row is
-- already gone, which is how the cascade from delete_workspace gets through.
create function private.protect_workspace_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and exists (
    select 1 from app.organizations o where o.id = old.organization_id
  ) then
    raise exception 'delete the workspace before removing its owner'
      using errcode = 'restrict_violation';
  end if;
  return old;
end $$;

create trigger memberships_protect_owner
  before delete on app.memberships
  for each row execute function private.protect_workspace_owner();

-- 3. Grants -----------------------------------------------------------------
revoke all on function private.current_org_id() from public;
revoke all on function private.current_org_role() from public;
revoke all on function private.create_workspace(text, text) from public;
revoke all on function private.delete_workspace() from public;
revoke all on function private.protect_workspace_owner() from public;
grant execute on function
  private.current_org_id(),
  private.current_org_role(),
  private.create_workspace(text, text),
  private.delete_workspace()
to authenticated;

grant select on app.organizations, app.memberships to authenticated;

-- 4. Row Level Security -----------------------------------------------------
alter table app.organizations enable row level security;
alter table app.memberships enable row level security;

create policy organizations_select on app.organizations for select to authenticated
  using (id = (select private.current_org_id()));
create policy memberships_select on app.memberships for select to authenticated
  using (organization_id = (select private.current_org_id()));

-- Members see each other's profile, and nobody else's. This still includes
-- the email address: the team list needs it.
drop policy profiles_select on app.profiles;
create policy profiles_select on app.profiles for select to authenticated
  using ((select private.current_session_is_active())
    and (id = (select auth.uid())
      or (select private.is_admin())
      or exists (
        select 1 from app.memberships m
        where m.user_id = profiles.id
          and m.organization_id = (select private.current_org_id())
      )));

-- Colleagues' pictures are served from the same private bucket.
drop policy avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select private.current_session_is_active())
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_admin())
      or exists (
        select 1 from app.memberships m
        where m.user_id::text = (storage.foldername(name))[1]
          and m.organization_id = (select private.current_org_id())
      )));
