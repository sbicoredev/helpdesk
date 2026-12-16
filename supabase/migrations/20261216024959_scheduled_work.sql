-- Work the app does on a clock: every minute the database calls
-- POST /api/jobs/scheduled on the app, which delivers any mail that is due
-- (mail that failed, or that nobody sent because the request that queued it
-- ended first). pg_cron runs the schedule and pg_net makes the request.

-- Supabase's own install statements. `if not exists` keeps this harmless on a
-- project that already enabled them from the dashboard.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Does nothing until Vault holds both secrets, so a local stack and CI, which
-- have none, never call anything. On a hosted project the owner creates them
-- once (see docs/operations/deployment.md):
--   app_url     the public address of the app, e.g. https://helpdesk.vercel.app
--   job_secret  the same value as JOB_SECRET in the app's environment
--
-- Note that pg_net writes the request, headers included, to a queue table until
-- it is sent, and Supabase documents that table as readable by every role that
-- can log in to the database (app_server among them). The secret is in that
-- queue for as long as the request waits, so it can do no more than the route
-- does anyway (deliver mail that is due), and it should be rotated if it ever
-- leaks. See docs/operations/security.md.
create function private.run_scheduled_work()
returns void language plpgsql security definer set search_path = '' as $$
declare
  app_url text;
  job_secret text;
begin
  select s.decrypted_secret into app_url
  from vault.decrypted_secrets s where s.name = 'app_url';
  select s.decrypted_secret into job_secret
  from vault.decrypted_secrets s where s.name = 'job_secret';

  if app_url is null or job_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(app_url, '/') || '/api/jobs/scheduled',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || job_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end $$;

-- Only the scheduler runs it (as the role that scheduled it, postgres).
revoke all on function private.run_scheduled_work() from public;

-- Scheduling under an existing name replaces that job, so this can be re-run.
select cron.schedule('scheduled-work', '* * * * *', 'select private.run_scheduled_work()');
