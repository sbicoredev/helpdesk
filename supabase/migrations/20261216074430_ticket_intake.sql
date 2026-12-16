-- How a customer's request gets in. Customers have no account and no session,
-- so there is no one to give a policy to: the server runs these two functions
-- as app_server, which can run nothing else with tickets. Each states exactly
-- what an anonymous visitor may do. See docs/architecture/database-security.md.

-- The company behind a public page. Only its name leaves the database: the
-- page needs nothing more, and the id stays inside.
create function private.get_public_workspace(p_slug text)
returns table (name text)
language sql stable security definer set search_path = '' as $$
  select o.name from app.organizations o where o.slug = p_slug
$$;

-- Creates a ticket and the customer's first message in one transaction.
--
-- The number comes from an update of the company's counter. That update locks
-- the company row until the transaction ends, so concurrent requests take
-- turns and every number is used once, with no gaps. A request that fails
-- after taking a number rolls the counter back with everything else.
--
-- The checks on length and content are the table constraints, so a caller that
-- skips the form's validation still cannot store something the form refuses.
create function private.submit_ticket(
  p_slug text, p_name text, p_email text, p_subject text, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid;
  ticket_number integer;
  new_ticket uuid;
  requester text := btrim(p_name);
begin
  update app.organizations o
  set next_ticket_number = o.next_ticket_number + 1
  where o.slug = p_slug
  returning o.id, o.next_ticket_number - 1 into org_id, ticket_number;
  if not found then
    raise exception 'no such workspace' using errcode = 'no_data_found';
  end if;

  insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values (org_id, ticket_number, btrim(p_subject), requester, lower(btrim(p_email)))
  returning id into new_ticket;

  insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values (new_ticket, org_id, 'customer', requester, p_message);
end $$;

revoke all on function private.get_public_workspace(text) from public;
revoke all on function private.submit_ticket(text, text, text, text, text) from public;
grant execute on function
  private.get_public_workspace(text),
  private.submit_ticket(text, text, text, text, text)
to app_server;
