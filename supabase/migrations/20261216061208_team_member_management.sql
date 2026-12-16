-- Changing who is what in a company, and removing people from it. Like the
-- rest of the company tables, memberships are never written directly: these
-- functions check the caller's role themselves.
-- See docs/architecture/database-security.md.

-- The owner moves a member between admin and agent. The owner's own role is
-- not for sale: there is one owner, who creates the company.
create function private.change_member_role(p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.current_org_role() is distinct from 'owner' then
    raise exception 'owner only' using errcode = 'insufficient_privilege';
  end if;
  if p_role not in ('admin', 'agent') then
    raise exception 'role must be admin or agent' using errcode = 'invalid_parameter_value';
  end if;

  update app.memberships m
  set role = p_role
  where m.user_id = p_user_id
    and m.organization_id = private.current_org_id()
    and m.role <> 'owner';
  if not found then
    raise exception 'no such member' using errcode = 'no_data_found';
  end if;
end $$;

-- The owner removes anyone but themself, an admin removes agents. The person
-- keeps their account and lands on onboarding the next time they load a page:
-- without a membership every policy that depends on a company fails closed.
create function private.remove_member(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_role text := private.current_org_role();
  target_role text;
begin
  if caller_role is null or caller_role = 'agent' then
    raise exception 'not allowed to remove members' using errcode = 'insufficient_privilege';
  end if;

  select m.role into target_role
  from app.memberships m
  where m.user_id = p_user_id and m.organization_id = private.current_org_id()
  for update;
  if not found then
    raise exception 'no such member' using errcode = 'no_data_found';
  end if;

  if p_user_id = auth.uid() or target_role = 'owner' then
    raise exception 'the owner and yourself cannot be removed' using errcode = 'restrict_violation';
  end if;
  if caller_role = 'admin' and target_role <> 'agent' then
    raise exception 'not allowed to remove that member' using errcode = 'insufficient_privilege';
  end if;

  delete from app.memberships m where m.user_id = p_user_id;
end $$;

revoke all on function private.change_member_role(uuid, text) from public;
revoke all on function private.remove_member(uuid) from public;
grant execute on function
  private.change_member_role(uuid, text),
  private.remove_member(uuid)
to authenticated;
