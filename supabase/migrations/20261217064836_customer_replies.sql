-- How a customer writes into their ticket. Like everything an anonymous visitor
-- may do, it is one function the server runs as app_server, and the link is the
-- only thing the caller supplies: the ticket, the company and the author all
-- come from the link and the ticket it belongs to. See
-- docs/architecture/database-security.md.

-- Adds the customer's message, puts the ticket back in the agents' queue and
-- tells whoever has the ticket. A link that is unknown, has run out or was
-- revoked answers P0002 (the three look the same, as in get_ticket_thread), and
-- a refused message (empty, only white space, over 5000 characters) is refused
-- by the table constraints before anything else changes.
--
-- The author is the name the customer gave when they filed the request. The
-- ticket row is locked until the end of the transaction, so a reply and an
-- agent's change of assignee or status take turns and the notification goes to
-- the person who really has the ticket.
create function private.post_customer_reply(p_token_hash bytea, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
begin
  select t.* into target
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  where l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now()
  for update of t;
  if not found then
    raise exception 'no such link' using errcode = 'no_data_found';
  end if;

  insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values (target.id, target.organization_id, 'customer', target.requester_name, p_body);

  -- A reply to a ticket that was waiting or resolved reopens it.
  update app.tickets t set status = 'open' where t.id = target.id and t.status <> 'open';

  if target.assignee_id is not null then
    perform private.create_notification(
      target.assignee_id,
      'New reply on #' || target.number,
      target.requester_name || ' replied to "' || target.subject || '".',
      jsonb_build_array(jsonb_build_object(
        'id', 'open',
        'label', 'Open ticket',
        'href', '/dashboard/tickets/' || target.id,
        'style', 'primary'))
    );
  end if;
end $$;

revoke all on function private.post_customer_reply(bytea, text) from public;
grant execute on function private.post_customer_reply(bytea, text) to app_server;
