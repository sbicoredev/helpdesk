-- Closes four ways the app's own mail and invitations could be abused. See
-- docs/architecture/database-security.md.

-- Like every table in `app`: Row Level Security on, and here no grants and no
-- policies, so only the functions below reach them.
alter table app.deleted_emails enable row level security;
alter table app.workspace_creations enable row level security;

-- 1. Mail limits outlive the company -------------------------------------------
-- Deleting a company deletes its mail, and the limits are counted from mail. So
-- each deleted row leaves behind what the limits need. A mail that was already
-- handed out may be on its way, so it counts as sent from this moment.
create function private.remember_deleted_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app.deleted_emails (id, organization_id, kind, recipient, created_at, sent_at)
  values (old.id, old.organization_id, old.kind, old.recipient, old.created_at,
    case
      when old.status = 'sent' then old.sent_at
      when old.status = 'pending' and old.attempts > 0 then now()
    end)
  on conflict (id) do nothing;
  return old;
end $$;

create trigger outbound_emails_remember_deleted
  before delete on app.outbound_emails
  for each row execute function private.remember_deleted_email();

revoke all on function private.remember_deleted_email() from public;

-- What every limit counts: the mail there is, and the mail that was deleted.
-- Not granted to anyone; only the SECURITY DEFINER functions below read it.
create view private.mail_history as
  select e.organization_id, e.kind, e.recipient, e.status, e.attempts,
    e.created_at, e.sent_at, e.next_attempt_at
  from app.outbound_emails e
  union all
  select d.organization_id, d.kind, d.recipient,
    case when d.sent_at is null then 'failed' else 'sent' end, 0,
    d.created_at, d.sent_at, null::timestamptz
  from app.deleted_emails d;

-- 2. A reply mail carries only the link ----------------------------------------
-- Anyone can sign up, create a company, file a ticket with a stranger's address
-- and reply to it, so whatever a reply mail quotes is text a stranger chose.
-- claim_due_emails as before (see 20261217064448_ticket_reply_mail_security.sql)
-- without the author and text of the reply, and counting deleted mail too.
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

  -- No limit looks further back than a day.
  delete from app.deleted_emails d
  where d.created_at <= now() - interval '24 hours'
    and (d.sent_at is null or d.sent_at <= now() - interval '24 hours');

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
  from private.mail_history e
  where (e.status = 'sent' and e.sent_at > now() - interval '24 hours')
     or (e.status = 'pending' and e.attempts > 0 and e.next_attempt_at > now());

  if budget <= 0 then
    return;
  end if;

  return query
  with used as (
    select e.organization_id, count(*) as n
    from private.mail_history e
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

-- submit_ticket as before (see 20261221063248_customer_first_files.sql), with
-- the address limit counting deleted mail too.
create or replace function private.submit_ticket(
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
  if (select count(*) from private.mail_history e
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

-- 3. Invitations --------------------------------------------------------------
-- invite_member as before (see 20261216054023_team_invitations_security.sql),
-- with three changes:
--   - it records who sent the invitation;
--   - it holds the caller's membership until the end, so a removal or demotion
--     at the same moment waits and then revokes what was just sent;
--   - it locks the company and then the address before counting, so invitations
--     sent at the same moment cannot all pass a limit.
create or replace function private.invite_member(p_email text, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller_role text;
  org_id uuid;
  address text := lower(btrim(p_email));
  new_id uuid;
begin
  perform 1 from app.memberships m where m.user_id = auth.uid() for share;
  caller_role := private.current_org_role();
  org_id := private.current_org_id();

  if caller_role is null
     or not (caller_role = 'owner' or (caller_role = 'admin' and p_role = 'agent')) then
    raise exception 'not allowed to invite that role' using errcode = 'insufficient_privilege';
  end if;

  if exists (
    select 1
    from app.memberships m join auth.users u on u.id = m.user_id
    where m.organization_id = org_id and lower(u.email) = address
  ) then
    raise exception 'already a member'
      using errcode = 'unique_violation', constraint = 'memberships_pkey';
  end if;

  perform pg_advisory_xact_lock(hashtext('invitations:company:' || org_id::text));
  perform pg_advisory_xact_lock(hashtext('invitations:address:' || address));

  update app.invitations i
  set revoked_at = now()
  where i.organization_id = org_id and i.email = address
    and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now();

  insert into app.invitations (organization_id, email, role, invited_by)
  values (org_id, address, p_role, auth.uid())
  returning id into new_id;

  if (select count(*) from app.invitations i
      where i.organization_id = org_id
        and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) > 20 then
    raise exception 'too many open invitations'
      using errcode = 'program_limit_exceeded', constraint = 'invitations_open_limit';
  end if;
  if (select count(*) from private.mail_history e
      where e.recipient = address and e.kind = 'invitation'
        and e.created_at > now() - interval '24 hours') >= 3 then
    raise exception 'too many invitations to this address'
      using errcode = 'program_limit_exceeded', constraint = 'invitations_recipient_limit';
  end if;

  insert into app.outbound_emails (organization_id, kind, invitation_id, recipient)
  values (org_id, 'invitation', new_id, address);

  return new_id;
end $$;

-- Someone who is removed, or demoted to agent, may no longer invite, so what
-- they sent and nobody has accepted is taken back. Invitations made before this
-- migration have no sender and are left to run out (7 days at most).
create function private.revoke_invitations_of_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.invitations i
  set revoked_at = now()
  where i.invited_by = old.user_id and i.organization_id = old.organization_id
    and i.accepted_at is null and i.revoked_at is null;
  return null;
end $$;

create trigger memberships_revoke_invitations_on_removal
  after delete on app.memberships
  for each row execute function private.revoke_invitations_of_member();

create trigger memberships_revoke_invitations_on_demotion
  after update of role on app.memberships
  for each row when (old.role <> 'agent' and new.role = 'agent')
  execute function private.revoke_invitations_of_member();

revoke all on function private.revoke_invitations_of_member() from public;

-- 4. Companies per account -----------------------------------------------------
-- create_workspace as before (see 20261215081603_workspace_security.sql), plus
-- at most 3 in 24 hours for one account. Each company has its own mail allowance,
-- so without this, deleting and creating again would keep granting a new one. A
-- call that fails rolls its record back and does not count.
create or replace function private.create_workspace(p_name text, p_slug text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid;
begin
  if not private.current_session_is_active() then
    raise exception 'not signed in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then
    raise exception 'verify your email first' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from app.memberships m where m.user_id = auth.uid()) then
    raise exception 'already in a workspace'
      using errcode = 'unique_violation', constraint = 'memberships_pkey';
  end if;

  perform pg_advisory_xact_lock(hashtext('workspace_creation:' || auth.uid()::text));
  delete from app.workspace_creations c
  where c.user_id = auth.uid() and c.created_at <= now() - interval '24 hours';
  if (select count(*) from app.workspace_creations c where c.user_id = auth.uid()) >= 3 then
    raise exception 'too many workspaces created'
      using errcode = 'program_limit_exceeded', constraint = 'workspaces_creation_limit';
  end if;
  insert into app.workspace_creations (user_id) values (auth.uid());

  insert into app.organizations (name, slug) values (p_name, p_slug)
  returning id into org_id;
  insert into app.memberships (user_id, organization_id, role)
  values (auth.uid(), org_id, 'owner');
  return org_id;
end $$;
