-- The mail outbox. Rows are written in the transaction of the change that
-- causes the mail, and the server takes them out again through the functions
-- below. No role gets a grant or a policy on the table itself, so app_server,
-- which has no table privileges anyway, can only do what these functions allow.
-- See docs/architecture/database-security.md.

alter table app.outbound_emails enable row level security;

-- Hands out mail that is due, at most p_limit rows, and makes each handed-out
-- row not due again for 2^attempts minutes. That one update is both the lease
-- (a second run cannot take the same mail while the first is sending) and the
-- backoff (a mail that failed is retried later and later).
--
-- Delivery is at least once: if the server dies after the provider accepted a
-- message but before mark_email_sent, the lease runs out and the mail is sent
-- again.
--
-- Two caps keep room in the provider's daily quota for sign-in mail: 50 per
-- company and 200 in total per rolling 24 hours. A mail counts from the moment
-- it is handed out, so a mail that is still being sent, or is waiting to be
-- retried, uses its share just like one that was delivered. Runs queue up on an
-- advisory lock, which is what stops two overlapping runs from both reading the
-- same unused quota.
create function private.claim_due_emails(p_limit integer)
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

create function private.mark_email_sent(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update app.outbound_emails e
  set status = 'sent', sent_at = now(), last_error = null
  where e.id = p_id and e.status = 'pending'
$$;

-- The row keeps the backoff that claim_due_emails set. After the fifth attempt
-- there is no next one.
create function private.mark_email_failed(p_id uuid, p_error text)
returns void language sql security definer set search_path = '' as $$
  update app.outbound_emails e
  set last_error = left(p_error, 200),
      status = case when e.attempts >= 5 then 'failed' else 'pending' end
  where e.id = p_id and e.status = 'pending'
$$;

revoke all on function private.claim_due_emails(integer) from public;
revoke all on function private.mark_email_sent(uuid) from public;
revoke all on function private.mark_email_failed(uuid, text) from public;
grant execute on function
  private.claim_due_emails(integer),
  private.mark_email_sent(uuid),
  private.mark_email_failed(uuid, text)
to app_server;
