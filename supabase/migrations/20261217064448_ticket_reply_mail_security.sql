-- The customer hears about a reply by mail. The mail is queued by the insert of
-- the message itself, so it exists exactly when the reply does: whatever route
-- writes a reply (post_message today) cannot forget it, and a reply that is
-- rolled back leaves no mail behind. See docs/architecture/database-security.md.

-- 1. Queue the mail ------------------------------------------------------------
-- Only a reply written by staff and meant for the customer queues anything. A
-- private note stays inside the company, and the customer's own messages need
-- no mail. The address is the ticket's own, never one given with the message.
create function private.queue_reply_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app.outbound_emails (organization_id, kind, ticket_id, message_id, recipient)
  select t.organization_id, 'ticket_reply', t.id, new.id, t.requester_email
  from app.tickets t
  where t.id = new.ticket_id;
  return null;
end $$;

create trigger messages_queue_reply_email
  after insert on app.messages
  for each row when (new.author_type = 'agent' and not new.is_internal)
  execute function private.queue_reply_email();

revoke all on function private.queue_reply_email() from public;

-- 2. Hand out mail, with the text of a reply ----------------------------------
-- claim_due_emails as before (see 20261216124224_ticket_links_security.sql),
-- plus the author and text of the reply a ticket_reply mail carries. Like the
-- confirmation, a reply mail gets a link of its own made when it is handed out.
drop function private.claim_due_emails(integer);
create function private.claim_due_emails(p_limit integer)
returns table (
  id uuid,
  kind text,
  recipient text,
  attempts integer,
  organization_name text,
  ticket_number integer,
  link_token text,
  author_name text,
  message_body text
)
language plpgsql security definer set search_path = '' as $$
declare
  per_company constant integer := 50;
  per_day constant integer := 200;
  max_attempts constant integer := 5;
  budget integer;
begin
  perform pg_advisory_xact_lock(hashtext('app.claim_due_emails'));

  -- A last attempt that never reported back is over, not pending forever.
  update app.outbound_emails e
  set status = 'failed', last_error = coalesce(e.last_error, 'no result recorded')
  where e.status = 'pending' and e.attempts >= max_attempts and e.next_attempt_at <= now();

  update app.outbound_emails e
  set status = 'failed', last_error = 'invitation closed'
  from app.invitations i
  where e.status = 'pending' and e.invitation_id = i.id
    and (i.accepted_at is not null or i.revoked_at is not null or i.expires_at <= now());

  select least(greatest(p_limit, 0), per_day - count(*))
  into budget
  from app.outbound_emails e
  where (e.status = 'sent' and e.sent_at > now() - interval '24 hours')
     or (e.status = 'pending' and e.attempts > 0 and e.next_attempt_at > now());

  if budget <= 0 then
    return;
  end if;

  return query
  with used as (
    select e.organization_id, count(*) as n
    from app.outbound_emails e
    where (e.status = 'sent' and e.sent_at > now() - interval '24 hours')
       or (e.status = 'pending' and e.attempts > 0 and e.next_attempt_at > now())
    group by e.organization_id
  ),
  candidates as (
    select e.id, e.organization_id, e.next_attempt_at, e.created_at,
      row_number() over (
        partition by e.organization_id
        order by e.next_attempt_at, e.created_at, e.id
      ) as place
    from app.outbound_emails e
    where e.status = 'pending' and e.next_attempt_at <= now()
  ),
  picked as (
    select c.id
    from candidates c
    left join used u on u.organization_id = c.organization_id
    where c.place <= per_company - coalesce(u.n, 0)
    order by c.next_attempt_at, c.created_at, c.id
    limit budget
  ),
  locked as (
    select e.id
    from app.outbound_emails e
    where e.id in (select p.id from picked p)
    for update skip locked
  ),
  claimed as (
    update app.outbound_emails e
    set attempts = e.attempts + 1,
        next_attempt_at = now() + make_interval(mins => power(2, e.attempts + 1)::integer)
    from locked l
    where e.id = l.id
    returning e.id, e.kind, e.recipient, e.attempts, e.organization_id, e.ticket_id, e.message_id
  )
  select c.id, c.kind, c.recipient, c.attempts, o.name, t.number,
    case when c.ticket_id is not null then private.issue_ticket_link(c.ticket_id) end,
    m.author_name, m.body
  from claimed c
  join app.organizations o on o.id = c.organization_id
  left join app.tickets t on t.id = c.ticket_id
  left join app.messages m on m.id = c.message_id;
end $$;

revoke all on function private.claim_due_emails(integer) from public;
grant execute on function private.claim_due_emails(integer) to app_server;
