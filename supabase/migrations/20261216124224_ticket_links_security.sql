-- The private link in a ticket mail, and the one place that reads a ticket
-- without a session. A customer proves who they are by holding the link: the
-- token is 32 random bytes, only its SHA-256 is stored, and nothing but the
-- functions below can reach the table. See docs/architecture/database-security.md.

create extension if not exists pgcrypto with schema extensions;

alter table app.ticket_links enable row level security;
-- No grants and no policies: not even app_server may touch the table.

-- 1. Issue a link -----------------------------------------------------------
-- Returns the token, which exists nowhere else once the caller lets go of it.
-- Not granted to anyone: claim_due_emails calls it for the mail it hands out,
-- so the server cannot create links of its own.
create function private.issue_ticket_link(p_ticket_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text := translate(
    encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
  insert into app.ticket_links (ticket_id, token_hash)
  values (p_ticket_id, sha256(convert_to(token, 'UTF8')));
  return token;
end $$;

revoke all on function private.issue_ticket_link(uuid) from public;

-- 2. Hand out mail, with the link of a ticket mail --------------------------
-- claim_due_emails as before (see 20261216054023_team_invitations_security.sql),
-- plus the ticket number and a fresh link for each ticket confirmation. The
-- token is made when the mail is handed out, because the mail is the only place
-- it is ever written down. A mail that is retried gets a new link; the earlier
-- one stays valid until it expires.
drop function private.claim_due_emails(integer);
create function private.claim_due_emails(p_limit integer)
returns table (
  id uuid,
  kind text,
  recipient text,
  attempts integer,
  organization_name text,
  ticket_number integer,
  link_token text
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
    returning e.id, e.kind, e.recipient, e.attempts, e.organization_id, e.ticket_id
  )
  select c.id, c.kind, c.recipient, c.attempts, o.name, t.number,
    case when c.ticket_id is not null then private.issue_ticket_link(c.ticket_id) end
  from claimed c
  join app.organizations o on o.id = c.organization_id
  left join app.tickets t on t.id = c.ticket_id;
end $$;

revoke all on function private.claim_due_emails(integer) from public;
grant execute on function private.claim_due_emails(integer) to app_server;

-- 3. Submit a ticket, now with its confirmation mail ------------------------
-- submit_ticket as before (see 20261216074430_ticket_intake.sql), plus the
-- mail. The form is open to anyone, so without a limit it could be used to send
-- mail to a stranger's address: at most 3 confirmations to one address in an
-- hour, whichever company they come from. The check happens before anything is
-- stored, under a lock on the address so two requests cannot both pass it.
create or replace function private.submit_ticket(
  p_slug text, p_name text, p_email text, p_subject text, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid;
  ticket_number integer;
  new_ticket uuid;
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
  values (new_ticket, org_id, 'customer', requester, p_message);

  insert into app.outbound_emails (organization_id, kind, ticket_id, recipient)
  values (org_id, 'ticket_confirmation', new_ticket, address);
end $$;

-- 4. Read a ticket with its link --------------------------------------------
-- What the page behind the link shows, or null when the link is unknown, has
-- run out or was revoked; the three cases look the same on purpose. Private
-- notes are filtered here, so no caller can forget to. Only what the customer
-- is meant to see leaves the database: no address, no internal ids.
create function private.get_ticket_thread(p_token_hash bytea)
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
          'createdAt', m.created_at
        ) order by m.created_at, m.id)
      from app.messages m
      where m.ticket_id = t.id and not m.is_internal
    ), '[]'::jsonb))
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  join app.organizations o on o.id = t.organization_id
  where l.token_hash = p_token_hash and l.revoked_at is null and l.expires_at > now()
$$;

revoke all on function private.get_ticket_thread(bytea) from public;
grant execute on function private.get_ticket_thread(bytea) to app_server;
