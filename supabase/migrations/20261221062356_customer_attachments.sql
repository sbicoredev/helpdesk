-- Files on a ticket from the customer's side. A customer has no session, so as
-- with everything an anonymous visitor may do, each step is a function the
-- server runs as app_server, and the ticket link is the only thing the caller
-- supplies: the ticket, the company and the file all come from it. See
-- docs/architecture/database-security.md.
--
-- A link now has a purpose. A `view` link is the one in a mail and does what it
-- always did. An `upload` link (made when a ticket is filed, see the next
-- migration) can only put files on that ticket's first message, so it must not
-- read the thread, reply, or ask for a new link: those functions are redefined
-- here to look at `view` links only.

-- 1. Links that read and reply are view links ---------------------------------
-- get_ticket_thread as before (see 20261216124224_ticket_links_security.sql),
-- plus the files of each public message. Their ids are what the page needs to
-- offer a download; nothing about where or by whom they were stored leaves.
create or replace function private.get_ticket_thread(p_token_hash bytea)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', o.name,
    'number', t.number,
    'subject', t.subject,
    'status', t.status,
    'createdAt', t.created_at,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
          'authorType', m.author_type,
          'authorName', m.author_name,
          'body', m.body,
          'createdAt', m.created_at,
          'attachments', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', a.id,
                'fileName', a.file_name,
                'mimeType', a.mime_type,
                'sizeBytes', a.size_bytes
              ) order by a.created_at, a.id)
            from app.attachments a
            where a.message_id = m.id
          ), '[]'::jsonb)
        ) order by m.created_at, m.id)
      from app.messages m
      where m.ticket_id = t.id and not m.is_internal
    ), '[]'::jsonb))
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  join app.organizations o on o.id = t.organization_id
  where l.token_hash = p_token_hash and l.purpose = 'view'
    and l.revoked_at is null and l.expires_at > now()
$$;

-- post_customer_reply, get_unusable_link and renew_ticket_link as before (see
-- 20261217064836_customer_replies.sql and 20261217070451_ticket_link_controls.sql),
-- looking at view links only.
create or replace function private.post_customer_reply(p_token_hash bytea, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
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

  insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values (target.id, target.organization_id, 'customer', target.requester_name, p_body);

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

create or replace function private.get_unusable_link(p_token_hash bytea)
returns text language sql stable security definer set search_path = '' as $$
  select o.name
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  join app.organizations o on o.id = t.organization_id
  where l.token_hash = p_token_hash and l.purpose = 'view'
    and (l.revoked_at is not null or l.expires_at <= now())
$$;

create or replace function private.renew_ticket_link(p_token_hash bytea)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
begin
  select t.* into target
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  where l.token_hash = p_token_hash and l.purpose = 'view'
    and (l.revoked_at is not null or l.expires_at <= now());
  if not found then
    raise exception 'no such link' using errcode = 'no_data_found';
  end if;

  perform pg_advisory_xact_lock(hashtext('link_renewal:' || target.id::text));
  if (select count(*) from app.outbound_emails e
      where e.ticket_id = target.id and e.kind = 'link_renewal'
        and e.created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too many new links for this ticket'
      using errcode = 'program_limit_exceeded', constraint = 'ticket_link_renewal_limit';
  end if;

  insert into app.outbound_emails (organization_id, kind, ticket_id, recipient)
  values (target.organization_id, 'link_renewal', target.id, target.requester_email);
end $$;

-- 2. Reserve a row before the file is stored ----------------------------------
-- As private.reserve_attachment (see 20261221040334_attachment_uploads.sql) but
-- for whoever holds a working link of either purpose. The row has no uploader.
-- Pending rows are told apart by ticket only, so at most 3 wait per ticket and
-- a fourth discards the oldest instead of failing. A link that is unknown, has
-- run out or was revoked answers P0002, the three alike.
create function private.reserve_customer_attachment(
  p_token_hash bytea, p_file_name text, p_mime_type text, p_size_bytes integer)
returns table (id uuid, object_path text)
language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
begin
  select t.* into target
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  where l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now();
  if not found then
    raise exception 'no such link' using errcode = 'no_data_found';
  end if;

  perform pg_advisory_xact_lock(hashtext('attachments:customer:' || target.id::text));
  update app.attachments a
  set discarded_at = now()
  where a.id in (
    select x.id from app.attachments x
    where x.ticket_id = target.id and x.uploader_id is null
      and x.message_id is null and x.discarded_at is null
    order by x.created_at desc, x.id desc
    offset 2);

  return query
  insert into app.attachments as a (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values (target.organization_id, target.id, p_file_name, p_mime_type, p_size_bytes)
  returning a.id, a.object_path;
end $$;

-- 3. Give up on a pending upload ----------------------------------------------
-- Only marks it; the scheduled job removes the object and then the row. A row
-- that is another ticket's, an agent's, already attached or not there is left
-- alone and answers the same.
create function private.discard_customer_attachment(p_token_hash bytea, p_attachment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
begin
  select t.* into target
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  where l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now();
  if not found then
    raise exception 'no such link' using errcode = 'no_data_found';
  end if;

  update app.attachments a
  set discarded_at = now()
  where a.id = p_attachment_id and a.ticket_id = target.id and a.uploader_id is null
    and a.message_id is null and a.discarded_at is null;
end $$;

-- 4. Put the files of a new ticket on its first message ------------------------
-- Only an `upload` link may: it is bound to that message when the ticket is
-- filed. The files must be pending, undiscarded uploads of this ticket and no
-- more than 3, all or none; naming one twice counts once. Calling again with
-- files that are already on the message is not an error, so a request that was
-- lost on the way back can be repeated. Same error codes as post_message:
-- P0002 for a link that does not work or a file that is not available, 54000
-- for too many.
create function private.attach_first_message_files(p_token_hash bytea, p_attachment_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  upload app.ticket_links;
  wanted uuid[] := array(select distinct f from unnest(coalesce(p_attachment_ids, '{}')) f);
begin
  select l.* into upload
  from app.ticket_links l
  where l.token_hash = p_token_hash and l.purpose = 'upload'
    and l.revoked_at is null and l.expires_at > now();
  if not found then
    raise exception 'no such link' using errcode = 'no_data_found';
  end if;
  if cardinality(wanted) > 3 then
    raise exception 'too many files' using errcode = 'program_limit_exceeded',
      constraint = 'messages_attachment_limit';
  end if;

  perform pg_advisory_xact_lock(hashtext('attachments:customer:' || upload.ticket_id::text));
  if (select count(*) from app.attachments a
      where a.id = any (wanted) and a.ticket_id = upload.ticket_id and a.uploader_id is null
        and ((a.message_id is null and a.discarded_at is null) or a.message_id = upload.message_id)
     ) <> cardinality(wanted) then
    raise exception 'attachment unavailable' using errcode = 'no_data_found',
      constraint = 'attachments_unavailable';
  end if;

  update app.attachments a
  set message_id = upload.message_id
  where a.id = any (wanted) and a.message_id is null;

  if (select count(*) from app.attachments a where a.message_id = upload.message_id) > 3 then
    raise exception 'too many files' using errcode = 'program_limit_exceeded',
      constraint = 'messages_attachment_limit';
  end if;
end $$;

-- 5. Look up a file to download -------------------------------------------------
-- Where the object is and what to call it, for a file on a public message of the
-- link's own ticket, and nothing otherwise. Only a view link may, so a pending
-- file, a file of a private note, a file of another ticket and a link that has
-- run out all return no row.
create function private.get_customer_attachment(p_token_hash bytea, p_attachment_id uuid)
returns table (object_path text, file_name text, mime_type text)
language sql stable security definer set search_path = '' as $$
  select a.object_path, a.file_name, a.mime_type
  from app.ticket_links l
  join app.attachments a on a.ticket_id = l.ticket_id
  join app.messages m on m.id = a.message_id and m.ticket_id = a.ticket_id
  where l.token_hash = p_token_hash and l.purpose = 'view'
    and l.revoked_at is null and l.expires_at > now()
    and a.id = p_attachment_id and not m.is_internal
$$;

-- 6. Grants ---------------------------------------------------------------------
revoke all on function private.reserve_customer_attachment(bytea, text, text, integer) from public;
revoke all on function private.discard_customer_attachment(bytea, uuid) from public;
revoke all on function private.attach_first_message_files(bytea, uuid[]) from public;
revoke all on function private.get_customer_attachment(bytea, uuid) from public;
grant execute on function
  private.reserve_customer_attachment(bytea, text, text, integer),
  private.discard_customer_attachment(bytea, uuid),
  private.attach_first_message_files(bytea, uuid[]),
  private.get_customer_attachment(bytea, uuid)
to app_server;
