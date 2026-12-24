-- Time limits for the app's own connection, and a daily job that deletes what
-- is past its retention period. See docs/architecture/database-security.md.

-- 1. Time limits ----------------------------------------------------------------
-- They belong to the login role: switching to `authenticated` with SET ROLE
-- does not pick up that role's settings. They apply to connections opened from
-- now on.
alter role app_server set statement_timeout = '15s';
alter role app_server set idle_in_transaction_session_timeout = '30s';

-- 2. Retention -------------------------------------------------------------------
-- Mail that is settled (sent or failed): 30 days. Pending mail stays, whatever
-- its age. Deleting mail leaves a copy in `deleted_emails` (see the trigger on
-- the table), so the last two statements run after the first and remove what no
-- limit can still count.
-- Notifications: 90 days, read or not.
-- Ticket links: 1 year after they expired. Until then an old link can still ask
-- for a new one.
create function private.purge_old_data()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from app.outbound_emails e
  where e.status in ('sent', 'failed')
    and coalesce(e.sent_at, e.created_at) < now() - interval '30 days';

  delete from app.notifications n
  where n.created_at < now() - interval '90 days';

  delete from app.ticket_links l
  where l.expires_at < now() - interval '1 year';

  delete from app.deleted_emails d
  where d.created_at <= now() - interval '24 hours'
    and (d.sent_at is null or d.sent_at <= now() - interval '24 hours');

  delete from app.workspace_creations w
  where w.created_at <= now() - interval '24 hours';
end $$;

-- Only the scheduler runs it (as the role that scheduled it, postgres).
revoke all on function private.purge_old_data() from public;

select cron.schedule('purge-old-data', '17 3 * * *', 'select private.purge_old_data()');
