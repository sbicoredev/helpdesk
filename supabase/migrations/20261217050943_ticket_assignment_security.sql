-- Working a ticket: changing its status, priority and assignee. Members of the
-- company may change those three columns and nothing else; the rest of a ticket
-- (what the customer wrote, its number, its company) stays as it was filed.
-- Creating and deleting tickets is still not for users. See
-- docs/architecture/database-security.md.

-- 1. Who may change what -----------------------------------------------------
grant update (status, priority, assignee_id) on app.tickets to authenticated;

-- A dead session has no company (current_org_id() is null), so it changes
-- nothing. The check repeats the filter so a row cannot be edited into another
-- company; organization_id has no grant anyway.
create policy tickets_update on app.tickets for update to authenticated
  using (organization_id = (select private.current_org_id()))
  with check (organization_id = (select private.current_org_id()));

-- 2. The assignee is a colleague ---------------------------------------------
-- A ticket can only be given to a member of its own company. The membership row
-- is locked until the transaction ends, so a member who is being removed at the
-- same moment cannot slip in behind the check: their removal waits, and then
-- clears the assignment (section 4) once it can see it.
create function private.check_ticket_assignee()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1
  from app.memberships m
  where m.user_id = new.assignee_id and m.organization_id = new.organization_id
  for key share;
  if not found then
    raise exception 'the assignee is not a member of this company'
      using errcode = 'check_violation', constraint = 'tickets_assignee_member';
  end if;
  return new;
end $$;

create trigger tickets_check_assignee
  before insert or update of assignee_id on app.tickets
  for each row when (new.assignee_id is not null)
  execute function private.check_ticket_assignee();

-- 3. Latest activity ----------------------------------------------------------
-- A change of status, priority or assignee is activity, like a message
-- (20261217044756_ticket_replies.sql). Saving the values it already had is not.
create function private.touch_ticket_on_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger tickets_touch_on_change
  before update on app.tickets
  for each row
  when (old.status is distinct from new.status
    or old.priority is distinct from new.priority
    or old.assignee_id is distinct from new.assignee_id)
  execute function private.touch_ticket_on_change();

-- 4. Someone who leaves a company leaves its tickets ------------------------
-- Whatever ends a membership, removing the member or deleting their account,
-- puts their tickets back in the queue. Their messages stay, under the name they
-- were written with.
create function private.unassign_departing_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.tickets t
  set assignee_id = null
  where t.assignee_id = old.user_id and t.organization_id = old.organization_id;
  return null;
end $$;

create trigger memberships_unassign_tickets
  after delete on app.memberships
  for each row execute function private.unassign_departing_member();

-- 5. Grants -------------------------------------------------------------------
revoke all on function private.check_ticket_assignee() from public;
revoke all on function private.touch_ticket_on_change() from public;
revoke all on function private.unassign_departing_member() from public;
