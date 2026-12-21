-- How an agent puts files on a reply. A file is uploaded before the message it
-- belongs to exists, so it starts as a pending row that only its uploader knows
-- the id of, and is attached when the message is sent. Like everything else
-- that writes ticket data, each step is a function that checks the caller
-- itself; none of them takes a company, an author or a path. See
-- docs/architecture/database-security.md.

-- 1. Reserve a row before the file is stored ---------------------------------
-- The server stores the object at the path this returns, and only after it
-- returns. Reserving first means an object always has a row the cleanup can
-- find, so nothing is stored that nobody can remove.
--
-- A person is writing one message at a time, so at most 3 uploads wait for it:
-- a fourth discards the oldest instead of failing. That way a composer that was
-- abandoned never leaves someone unable to attach anything until the cleanup
-- runs. The lock keeps two uploads at once from both counting two.
create function private.reserve_attachment(
  p_ticket_id uuid, p_file_name text, p_mime_type text, p_size_bytes integer)
returns table (id uuid, object_path text)
language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid := private.current_org_id();
begin
  if org_id is null then
    raise exception 'not a member of a workspace' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from app.tickets t where t.id = p_ticket_id and t.organization_id = org_id
  ) then
    raise exception 'no such ticket' using errcode = 'no_data_found';
  end if;

  perform pg_advisory_xact_lock(hashtext('attachments:' || auth.uid()::text || p_ticket_id::text));
  update app.attachments a
  set discarded_at = now()
  where a.id in (
    select x.id from app.attachments x
    where x.ticket_id = p_ticket_id and x.uploader_id = auth.uid()
      and x.message_id is null and x.discarded_at is null
    order by x.created_at desc, x.id desc
    offset 2);

  return query
  insert into app.attachments as a (organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes)
  values (org_id, p_ticket_id, auth.uid(), p_file_name, p_mime_type, p_size_bytes)
  returning a.id, a.object_path;
end $$;

-- 2. Give up on a pending upload -----------------------------------------------
-- Only marks it: the scheduled job removes the object and then the row. A row
-- that is not the caller's, is already attached or is not there is left alone
-- and answers the same, so the call says nothing about other people's files.
create function private.discard_attachment(p_attachment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid := private.current_org_id();
begin
  if org_id is null then
    raise exception 'not a member of a workspace' using errcode = 'insufficient_privilege';
  end if;
  update app.attachments a
  set discarded_at = now()
  where a.id = p_attachment_id and a.organization_id = org_id
    and a.uploader_id = auth.uid() and a.message_id is null and a.discarded_at is null;
end $$;

-- 3. Send a message with its files ---------------------------------------------
-- post_message as before (see 20261217044756_ticket_replies.sql), plus the
-- files. They must be the caller's own pending uploads on this ticket, at most
-- 3: all of them or none, and the message is not written if one is missing.
-- Naming a file twice counts once. The mail a reply queues is unchanged.
drop function private.post_message(uuid, text, boolean, text);
create function private.post_message(
  p_ticket_id uuid, p_body text, p_internal boolean, p_status text default null,
  p_attachment_ids uuid[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid := private.current_org_id();
  author text;
  new_message uuid;
  wanted uuid[] := array(select distinct f from unnest(coalesce(p_attachment_ids, '{}')) f);
  attached integer;
begin
  if org_id is null then
    raise exception 'not a member of a workspace' using errcode = 'insufficient_privilege';
  end if;
  if p_internal and p_status is not null then
    raise exception 'a private note does not change the status'
      using errcode = 'invalid_parameter_value';
  end if;
  if cardinality(wanted) > 3 then
    raise exception 'too many files' using errcode = 'program_limit_exceeded',
      constraint = 'messages_attachment_limit';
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
  values (p_ticket_id, org_id, 'agent', auth.uid(), author, p_body, p_internal)
  returning id into new_message;

  if cardinality(wanted) > 0 then
    update app.attachments a
    set message_id = new_message
    where a.id = any (wanted) and a.ticket_id = p_ticket_id and a.uploader_id = auth.uid()
      and a.message_id is null and a.discarded_at is null;
    get diagnostics attached = row_count;
    if attached <> cardinality(wanted) then
      raise exception 'attachment unavailable' using errcode = 'no_data_found',
        constraint = 'attachments_unavailable';
    end if;
  end if;

  if not p_internal then
    update app.tickets t
    set status = coalesce(p_status, 'pending')
    where t.id = p_ticket_id;
  end if;
end $$;

-- 4. Grants -------------------------------------------------------------------
revoke all on function private.reserve_attachment(uuid, text, text, integer) from public;
revoke all on function private.discard_attachment(uuid) from public;
revoke all on function private.post_message(uuid, text, boolean, text, uuid[]) from public;
grant execute on function
  private.reserve_attachment(uuid, text, text, integer),
  private.discard_attachment(uuid),
  private.post_message(uuid, text, boolean, text, uuid[])
to authenticated;
