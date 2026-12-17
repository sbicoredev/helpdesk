-- How staff write into a conversation. Like the other company tables, messages
-- are never written directly: post_message checks the caller itself and decides
-- who the author is. It has no parameter for the author or the company, so
-- nobody can write as a colleague, as the customer, or into another company's
-- ticket. See docs/architecture/database-security.md.

-- 1. Reply to the customer or add a private note ------------------------------
-- A reply puts the ticket in the status the agent chose, "pending" (waiting for
-- the customer) when they chose none. A note is not part of the conversation
-- with the customer and leaves the status alone, so naming one is a mistake.
--
-- The message and the status change are one transaction: a message that is
-- refused (empty, too long) or a status that does not exist changes nothing.
-- The length and content checks are the table constraints.
create function private.post_message(
  p_ticket_id uuid, p_body text, p_internal boolean, p_status text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid := private.current_org_id();
  author text;
begin
  if org_id is null then
    raise exception 'not a member of a workspace' using errcode = 'insufficient_privilege';
  end if;
  if p_internal and p_status is not null then
    raise exception 'a private note does not change the status'
      using errcode = 'invalid_parameter_value';
  end if;
  if not exists (
    select 1 from app.tickets t where t.id = p_ticket_id and t.organization_id = org_id
  ) then
    raise exception 'no such ticket' using errcode = 'no_data_found';
  end if;

  -- A profile name may be empty; the conversation still needs someone to name.
  select left(coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1)), 100)
  into author
  from app.profiles p
  where p.id = auth.uid();

  insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body, is_internal)
  values (p_ticket_id, org_id, 'agent', auth.uid(), author, p_body, p_internal);

  if not p_internal then
    update app.tickets t
    set status = coalesce(p_status, 'pending')
    where t.id = p_ticket_id;
  end if;
end $$;

-- 2. Latest activity ----------------------------------------------------------
-- tickets.updated_at is what the agent list sorts by, so any new message, from
-- either side and by whatever route, moves its ticket up. It never moves a
-- ticket back: a message dated before the latest activity changes nothing, and
-- neither does the first message of a ticket, which shares its creation time.
create function private.touch_ticket_on_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.tickets t
  set updated_at = new.created_at
  where t.id = new.ticket_id and t.updated_at < new.created_at;
  return null;
end $$;

create trigger messages_touch_ticket
  after insert on app.messages
  for each row execute function private.touch_ticket_on_message();

-- 3. Grants -------------------------------------------------------------------
revoke all on function private.post_message(uuid, text, boolean, text) from public;
revoke all on function private.touch_ticket_on_message() from public;
grant execute on function private.post_message(uuid, text, boolean, text) to authenticated;
