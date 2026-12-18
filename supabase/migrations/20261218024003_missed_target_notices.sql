-- Telling staff when a target has run out. The scheduled job calls this once a
-- minute (see 20261216024959_scheduled_work.sql and the job route). Each missed
-- target is announced once: the ticket is marked in the same statement that
-- finds it, so two runs at the same time, or the same run twice, cannot both
-- announce it. See docs/architecture/database-security.md.
--
-- What counts is a clock that is still running past its due time, the same
-- tickets the agent list shows as overdue: an unanswered ticket whose first
-- reply is due, and an open ticket whose resolution is due. A ticket that is
-- answered or resolved late before the job notices has nothing left to act on,
-- and one that waits for the customer has stopped its resolution clock, so
-- neither is announced.
--
-- The assignee is told. A ticket nobody has goes to the company's owner and
-- admins, who can hand it to someone. Returns how many notifications it made.
create function private.notify_missed_targets()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  late_first_replies integer;
  late_resolutions integer;
begin
  with missed as (
    update app.tickets t
    set first_response_breach_notified_at = now()
    where t.first_response_breach_notified_at is null
      and t.first_responded_at is null
      and t.resolved_at is null
      and t.first_response_due_at <= now()
    returning t.id, t.organization_id, t.number, t.subject, t.assignee_id
  ),
  told as (
    select private.create_notification(
      r.user_id,
      'First reply overdue on #' || m.number,
      'The first reply to "' || m.subject || '" is overdue.',
      jsonb_build_array(jsonb_build_object(
        'id', 'open',
        'label', 'Open ticket',
        'href', '/dashboard/tickets/' || m.id,
        'style', 'primary'))
    )
    from missed m
    cross join lateral (
      select m.assignee_id as user_id where m.assignee_id is not null
      union all
      select ms.user_id from app.memberships ms
      where m.assignee_id is null
        and ms.organization_id = m.organization_id
        and ms.role in ('owner', 'admin')
    ) r
  )
  select count(*) into late_first_replies from told;

  with missed as (
    update app.tickets t
    set resolution_breach_notified_at = now()
    where t.resolution_breach_notified_at is null
      and t.status = 'open'
      and t.resolution_due_at <= now()
    returning t.id, t.organization_id, t.number, t.subject, t.assignee_id
  ),
  told as (
    select private.create_notification(
      r.user_id,
      'Resolution overdue on #' || m.number,
      '"' || m.subject || '" was not resolved within its target.',
      jsonb_build_array(jsonb_build_object(
        'id', 'open',
        'label', 'Open ticket',
        'href', '/dashboard/tickets/' || m.id,
        'style', 'primary'))
    )
    from missed m
    cross join lateral (
      select m.assignee_id as user_id where m.assignee_id is not null
      union all
      select ms.user_id from app.memberships ms
      where m.assignee_id is null
        and ms.organization_id = m.organization_id
        and ms.role in ('owner', 'admin')
    ) r
  )
  select count(*) into late_resolutions from told;

  return late_first_replies + late_resolutions;
end $$;

revoke all on function private.notify_missed_targets() from public;
grant execute on function private.notify_missed_targets() to app_server;
