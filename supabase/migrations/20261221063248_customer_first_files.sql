-- The two places where a customer's message is written now carry files: a new
-- ticket's first message, whose form hands back a short-lived upload link, and a
-- reply, which names the files it attaches. Both keep their old calls working
-- (the new parameter has a default), as post_message did. See
-- docs/architecture/database-security.md.

-- 1. The upload link of a new ticket ---------------------------------------------
-- Valid for 15 minutes and bound to the first message, so all it can ever do is
-- put files on it (see 20261221062356_customer_attachments.sql). The token is
-- made when the ticket is filed and returned to the caller once; only its hash
-- is stored. Not granted to anyone: submit_ticket calls it, so the server cannot
-- mint upload links of its own.
create function private.issue_upload_link(p_ticket_id uuid, p_message_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text := translate(
    encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
  insert into app.ticket_links (ticket_id, token_hash, purpose, message_id, expires_at)
  values (p_ticket_id, sha256(convert_to(token, 'UTF8')), 'upload', p_message_id,
    now() + interval '15 minutes');
  return token;
end $$;

revoke all on function private.issue_upload_link(uuid, uuid) from public;

-- 2. Submit a ticket, and say whether files are coming ---------------------------
-- submit_ticket as before (see 20261216124224_ticket_links_security.sql). When
-- the form has files to send it asks for an upload link, which is returned;
-- otherwise the answer is null and no link is made.
drop function private.submit_ticket(text, text, text, text, text);
create function private.submit_ticket(
  p_slug text, p_name text, p_email text, p_subject text, p_message text,
  p_wants_upload boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid;
  ticket_number integer;
  new_ticket uuid;
  first_message uuid;
  requester text := btrim(p_name);
  address text := lower(btrim(p_email));
begin
  perform pg_advisory_xact_lock(hashtext('ticket_confirmation:' || address));
  if (select count(*) from app.outbound_emails e
      where e.recipient = address and e.kind = 'ticket_confirmation'
        and e.created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too many requests from this address'
      using errcode = 'program_limit_exceeded', constraint = 'tickets_recipient_limit';
  end if;

  update app.organizations o
  set next_ticket_number = o.next_ticket_number + 1
  where o.slug = p_slug
  returning o.id, o.next_ticket_number - 1 into org_id, ticket_number;
  if not found then
    raise exception 'no such workspace' using errcode = 'no_data_found';
  end if;

  insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values (org_id, ticket_number, btrim(p_subject), requester, address)
  returning id into new_ticket;

  insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values (new_ticket, org_id, 'customer', requester, p_message)
  returning id into first_message;

  insert into app.outbound_emails (organization_id, kind, ticket_id, recipient)
  values (org_id, 'ticket_confirmation', new_ticket, address);

  if p_wants_upload then
    return private.issue_upload_link(new_ticket, first_message);
  end if;
  return null;
end $$;

revoke all on function private.submit_ticket(text, text, text, text, text, boolean) from public;
grant execute on function private.submit_ticket(text, text, text, text, text, boolean) to app_server;

-- 3. A customer's reply, with files ------------------------------------------------
-- post_customer_reply as before (see 20261217064836_customer_replies.sql and
-- 20261221062356_customer_attachments.sql), plus the files. They must be pending,
-- undiscarded uploads of this ticket's customer, at most 3, all or none; naming
-- one twice counts once, and the message is not written if one is missing. Same
-- error codes as post_message.
drop function private.post_customer_reply(bytea, text);
create function private.post_customer_reply(
  p_token_hash bytea, p_body text, p_attachment_ids uuid[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
  new_message uuid;
  wanted uuid[] := array(select distinct f from unnest(coalesce(p_attachment_ids, '{}')) f);
  attached integer;
begin
  select t.* into target
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  where l.token_hash = p_token_hash and l.purpose = 'view'
    and l.revoked_at is null and l.expires_at > now()
  for update of t;
  if not found then
    raise exception 'no such link' using errcode = 'no_data_found';
  end if;
  if cardinality(wanted) > 3 then
    raise exception 'too many files' using errcode = 'program_limit_exceeded',
      constraint = 'messages_attachment_limit';
  end if;

  insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values (target.id, target.organization_id, 'customer', target.requester_name, p_body)
  returning id into new_message;

  if cardinality(wanted) > 0 then
    perform pg_advisory_xact_lock(hashtext('attachments:customer:' || target.id::text));
    update app.attachments a
    set message_id = new_message
    where a.id = any (wanted) and a.ticket_id = target.id and a.uploader_id is null
      and a.message_id is null and a.discarded_at is null;
    get diagnostics attached = row_count;
    if attached <> cardinality(wanted) then
      raise exception 'attachment unavailable' using errcode = 'no_data_found',
        constraint = 'attachments_unavailable';
    end if;
  end if;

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

revoke all on function private.post_customer_reply(bytea, text, uuid[]) from public;
grant execute on function private.post_customer_reply(bytea, text, uuid[]) to app_server;
