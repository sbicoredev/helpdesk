-- There is no site-wide administrator any more: what a person may do depends on
-- their role in their own company. Policies stop reading the role first, because
-- a function cannot be dropped while a policy uses it.

drop policy profiles_select on app.profiles;
create policy profiles_select on app.profiles for select to authenticated
  using ((select private.current_session_is_active())
    and (id = (select auth.uid())
      or exists (
        select 1 from app.memberships m
        where m.user_id = profiles.id
          and m.organization_id = (select private.current_org_id())
      )));

drop policy avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select private.current_session_is_active())
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from app.memberships m
        where m.user_id::text = (storage.foldername(name))[1]
          and m.organization_id = (select private.current_org_id())
      )));

drop function private.admin_set_role(uuid, text);
drop function private.admin_set_ban_reason(uuid, text);
drop function private.admin_revoke_sessions(uuid);
drop function private.assert_admin_target(uuid);
drop function private.is_admin();
