-- The minute job: it is scheduled, it stays quiet until Vault holds both
-- secrets, it then makes exactly one request with the bearer secret, and
-- nobody but the scheduler can run it.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(16);

select is((select count(*) from cron.job where jobname = 'scheduled-work'), 1::bigint,
  'the job is scheduled once');
select is((select schedule from cron.job where jobname = 'scheduled-work'), '* * * * *', '... every minute');
select is((select command from cron.job where jobname = 'scheduled-work'),
  'select private.run_scheduled_work()', '... and runs the function');

select lives_ok($$ select private.run_scheduled_work() $$, 'with no secrets the job runs without error');
select is((select count(*) from net.http_request_queue), 0::bigint, '... and makes no request');

select vault.create_secret('https://helpdesk.example.test/', 'app_url');
select private.run_scheduled_work();
select is((select count(*) from net.http_request_queue), 0::bigint, 'with only the address it still makes no request');

delete from vault.secrets;
select vault.create_secret('0123456789abcdef0123456789abcdef', 'job_secret');
select private.run_scheduled_work();
select is((select count(*) from net.http_request_queue), 0::bigint, 'with only the secret it still makes no request');

select vault.create_secret('https://helpdesk.example.test/', 'app_url');
select private.run_scheduled_work();
select is((select count(*) from net.http_request_queue), 1::bigint, 'with both it makes one request');
select is((select url from net.http_request_queue), 'https://helpdesk.example.test/api/jobs/scheduled',
  '... to the job route, without a doubled slash');
select is((select headers ->> 'Authorization' from net.http_request_queue), 'Bearer 0123456789abcdef0123456789abcdef',
  '... with the secret as a bearer token');

-- Who may run it ---------------------------------------------------------------
grant usage on schema extensions to app_server;
grant execute on all functions in schema extensions to app_server;
select is((select count(*) from unnest(array['anon', 'authenticated', 'app_server', 'service_role']) r
  where has_function_privilege(r, 'private.run_scheduled_work()', 'execute')),
  0::bigint, 'no role the app uses can run the job');
select is((select proowner::regrole::text from pg_proc where oid = 'private.run_scheduled_work()'::regprocedure),
  'postgres', 'it is owned by postgres, which is also who the scheduler runs it as');

set local role authenticated;
select throws_ok($$ select private.run_scheduled_work() $$, '42501', null, 'authenticated cannot run it');
reset role;
set local role anon;
select throws_ok($$ select private.run_scheduled_work() $$, '42501', null, 'anon cannot run it');
reset role;
set local role app_server;
select throws_ok($$ select private.run_scheduled_work() $$, '42501', null, 'app_server cannot run it');
reset role;

-- Scheduling again under the same name replaces the job, so the migration can be re-run.
select cron.schedule('scheduled-work', '* * * * *', 'select private.run_scheduled_work()');
select is((select count(*) from cron.job where jobname = 'scheduled-work'), 1::bigint,
  'scheduling again does not create a second job');

select * from finish();
rollback;
