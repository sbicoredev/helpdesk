-- Taking a ticket link back, and getting a new one when it no longer works.
-- The first is an agent's call and checks the caller itself; the other two are
-- what the server runs as app_server for a visitor who holds a link that has run
-- out or was revoked. Neither of those takes an address: the new link can only
-- go to the address the ticket already has. See
-- docs/architecture/database-security.md.

-- 1. Revoke every link of a ticket ---------------------------------------------
-- Any member of the company may do it, whatever their role: it only closes
-- doors, and a customer can ask for a new link. The error codes are those of
-- post_message, so the app answers both the same way. Links that are already
-- revoked keep the time they were revoked at.
create function private.revoke_ticket_links(p_ticket_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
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

  update app.ticket_links l
  set revoked_at = now()
  where l.ticket_id = p_ticket_id and l.revoked_at is null;
end $$;

revoke all on function private.revoke_ticket_links(uuid) from public;
grant execute on function private.revoke_ticket_links(uuid) to authenticated;

-- 2. Recognise a link that no longer works -------------------------------------
-- The page behind a link that is unknown looks the same as any other missing
-- page. A link that did exist but has run out or was revoked can offer a new
-- one instead, and for that the page needs to know it existed. The answer is the
-- company's name and nothing else: no subject, no number, no address.
create function private.get_unusable_link(p_token_hash bytea)
returns text language sql stable security definer set search_path = '' as $$
  select o.name
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  join app.organizations o on o.id = t.organization_id
  where l.token_hash = p_token_hash and (l.revoked_at is not null or l.expires_at <= now())
$$;

revoke all on function private.get_unusable_link(bytea) from public;
grant execute on function private.get_unusable_link(bytea) to app_server;

-- 3. Ask for a new link ---------------------------------------------------------
-- Works only for a link that no longer works: whoever holds a usable link has no
-- need of one, and an unknown link is not a ticket. Both answer P0002, as does
-- get_ticket_thread for a link it cannot show.
--
-- The mail goes to the ticket's own address, never to one the caller names, and
-- carries nothing but fixed text and the new link, which claim_due_emails makes
-- when it hands the mail out. At most 3 a ticket in an hour, so a link that
-- leaked cannot be used to send a customer's inbox full of mail. The check
-- happens before anything is stored, under a lock on the ticket so two requests
-- at once cannot both pass it.
create function private.renew_ticket_link(p_token_hash bytea)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target app.tickets;
begin
  select t.* into target
  from app.ticket_links l
  join app.tickets t on t.id = l.ticket_id
  where l.token_hash = p_token_hash and (l.revoked_at is not null or l.expires_at <= now());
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

revoke all on function private.renew_ticket_link(bytea) from public;
grant execute on function private.renew_ticket_link(bytea) to app_server;
