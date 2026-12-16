-- Inviting people into a company. There is no invitation token: an invitation
-- is addressed to an email address and can only be taken by the account that
-- owns that address (verified), so there is nothing to leak. Nobody writes the
-- table directly; the functions below check the caller themselves.
-- See docs/architecture/database-security.md.

alter table app.invitations enable row level security;

-- Owner and admin see their company's invitations. The invitee has no company
-- yet, so they read theirs through pending_invitations() instead.
grant select on app.invitations to authenticated;
create policy invitations_select on app.invitations for select to authenticated
  using (organization_id = (select private.current_org_id())
    and (select private.current_org_role()) in ('owner', 'admin'));

-- 1. Invite -----------------------------------------------------------------
-- The owner invites admins and agents, an admin invites agents. The invitation
-- and its mail are written together, so there is never one without the other.
--
-- Two limits stop the form from being turned into a way to send mail to
-- strangers: at most 20 open invitations per company, and at most 3 invitation
-- mails to one address in 24 hours, from any company. They are checked after the
-- insert so that inviting someone twice is reported as that, not as a limit; the
-- exception undoes the insert.
--
-- An invitation that ran out is still "open" as far as the unique index is
-- concerned, so inviting the same address again closes it first.
create function private.invite_member(p_email text, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  caller_role text := private.current_org_role();
  org_id uuid := private.current_org_id();
  address text := lower(btrim(p_email));
  new_id uuid;
begin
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

  update app.invitations i
  set revoked_at = now()
  where i.organization_id = org_id and i.email = address
    and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now();

  insert into app.invitations (organization_id, email, role)
  values (org_id, address, p_role)
  returning id into new_id;

  if (select count(*) from app.invitations i
      where i.organization_id = org_id
        and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) > 20 then
    raise exception 'too many open invitations'
      using errcode = 'program_limit_exceeded', constraint = 'invitations_open_limit';
  end if;
  if (select count(*) from app.outbound_emails e
      where e.recipient = address and e.kind = 'invitation'
        and e.created_at > now() - interval '24 hours') >= 3 then
    raise exception 'too many invitations to this address'
      using errcode = 'program_limit_exceeded', constraint = 'invitations_recipient_limit';
  end if;

  insert into app.outbound_emails (organization_id, kind, invitation_id, recipient)
  values (org_id, 'invitation', new_id, address);

  return new_id;
end $$;

-- 2. Revoke -----------------------------------------------------------------
-- Whoever could have sent it can take it back. Its mail, if still waiting, is
-- dropped by claim_due_emails.
create function private.revoke_invitation(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_role text := private.current_org_role();
  invited_role text;
begin
  if caller_role is null or caller_role = 'agent' then
    raise exception 'not allowed to revoke invitations' using errcode = 'insufficient_privilege';
  end if;

  select i.role into invited_role
  from app.invitations i
  where i.id = p_id and i.organization_id = private.current_org_id()
    and i.accepted_at is null and i.revoked_at is null
  for update;
  if not found then
    raise exception 'no such open invitation' using errcode = 'no_data_found';
  end if;
  if caller_role = 'admin' and invited_role <> 'agent' then
    raise exception 'not allowed to revoke that invitation' using errcode = 'insufficient_privilege';
  end if;

  update app.invitations i set revoked_at = now() where i.id = p_id;
end $$;

-- 3. The invitee ------------------------------------------------------------
-- What the signed-in user has been invited to. Only for a verified address,
-- which is what makes the address match worth anything, and only while they are
-- in no company.
create function private.pending_invitations()
returns table (id uuid, organization_name text, invited_role text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, o.name, i.role, i.expires_at
  from app.invitations i
  join app.organizations o on o.id = i.organization_id
  join auth.users u on u.id = auth.uid()
  where private.current_session_is_active()
    and u.email_confirmed_at is not null
    and lower(u.email) = i.email
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    and not exists (select 1 from app.memberships m where m.user_id = u.id)
  order by i.created_at desc
$$;

create function private.accept_invitation(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  address text;
  invited app.invitations;
begin
  if not private.current_session_is_active() then
    raise exception 'not signed in' using errcode = 'insufficient_privilege';
  end if;
  select lower(u.email) into address
  from auth.users u
  where u.id = auth.uid() and u.email_confirmed_at is not null;
  if address is null then
    raise exception 'verify your email first' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from app.memberships m where m.user_id = auth.uid()) then
    raise exception 'already in a workspace'
      using errcode = 'unique_violation', constraint = 'memberships_pkey';
  end if;

  select * into invited
  from app.invitations i
  where i.id = p_id and i.email = address
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
  for update;
  if not found then
    raise exception 'no such open invitation' using errcode = 'no_data_found';
  end if;

  insert into app.memberships (user_id, organization_id, role)
  values (auth.uid(), invited.organization_id, invited.role);
  update app.invitations i set accepted_at = now() where i.id = p_id;
  return invited.organization_id;
end $$;

-- 4. Mail for a closed invitation -------------------------------------------
-- claim_due_emails as before (see 20261215094349_email_outbox_security.sql),
-- plus one step: mail about an invitation that was accepted, revoked or has run
-- out is closed as failed instead of being sent.
create or replace function private.claim_due_emails(p_limit integer)
returns table (
  id uuid,
  kind text,
  recipient text,
  attempts integer,
  organization_name text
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
    returning e.id, e.kind, e.recipient, e.attempts, e.organization_id
  )
  select c.id, c.kind, c.recipient, c.attempts, o.name
  from claimed c
  join app.organizations o on o.id = c.organization_id;
end $$;

-- 5. Grants -----------------------------------------------------------------
revoke all on function private.invite_member(text, text) from public;
revoke all on function private.revoke_invitation(uuid) from public;
revoke all on function private.pending_invitations() from public;
revoke all on function private.accept_invitation(uuid) from public;
grant execute on function
  private.invite_member(text, text),
  private.revoke_invitation(uuid),
  private.pending_invitations(),
  private.accept_invitation(uuid)
to authenticated;
