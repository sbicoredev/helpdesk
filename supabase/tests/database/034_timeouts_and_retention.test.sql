-- The app's connection has time limits, and the daily job deletes exactly what
-- is past its retention period. now() is frozen inside a transaction, so every
-- age below is exact.
begin;
select plan(14);

-- Time limits ------------------------------------------------------------------
select ok((select rolconfig @> array['statement_timeout=15s'] from pg_roles where rolname = 'app_server'),
  'app_server statements are cut off after 15 seconds');
select ok((select rolconfig @> array['idle_in_transaction_session_timeout=30s'] from pg_roles where rolname = 'app_server'),
  '... and an idle transaction after 30');

-- The job -----------------------------------------------------------------------
select is((select schedule from cron.job where jobname = 'purge-old-data'), '17 3 * * *',
  'the purge is scheduled daily');
select is((select command from cron.job where jobname = 'purge-old-data'),
  'select private.purge_old_data()', '... and runs the function');
select is((select count(*) from unnest(array['anon', 'authenticated', 'app_server', 'service_role']) r
  where has_function_privilege(r, 'private.purge_old_data()', 'execute')),
  0::bigint, 'no role the app uses can run it');

-- Data on both sides of each limit -----------------------------------------------
insert into auth.users (id, email, email_confirmed_at)
values ('a0000000-0000-0000-0000-00000000000a', 'a@example.test', now());
insert into app.organizations (id, name, slug)
values ('10000000-0000-0000-0000-000000000000', 'Acme', 'acme');
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email,
  first_response_target_seconds, resolution_target_seconds, first_response_due_at, resolution_due_at)
values ('20000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 1,
  'Help', 'Cleo', 'cleo@example.test', 60, 60, now(), now());

insert into app.outbound_emails (organization_id, kind, ticket_id, recipient, status, attempts, created_at, sent_at)
select '10000000-0000-0000-0000-000000000000', 'ticket_confirmation', '20000000-0000-0000-0000-000000000000',
  v.recipient, v.status, v.attempts, now() - v.created, now() - v.sent
from (values
  ('old-sent@example.test', 'sent', 1, interval '31 days', interval '31 days'),
  ('old-failed@example.test', 'failed', 5, interval '31 days', null),
  ('late-sent@example.test', 'sent', 1, interval '31 days', interval '29 days'),
  ('new-failed@example.test', 'failed', 5, interval '29 days', null),
  ('old-pending@example.test', 'pending', 0, interval '31 days', null)
) v (recipient, status, attempts, created, sent);

-- Signing up made a welcome notification; only the ones below matter here.
delete from app.notifications;
insert into app.notifications (user_id, title, body, status, created_at)
select 'a0000000-0000-0000-0000-00000000000a', v.title, 'x', v.status, now() - v.age
from (values
  ('old read', 'read', interval '91 days'),
  ('old unread', 'unread', interval '91 days'),
  ('recent', 'unread', interval '89 days')
) v (title, status, age);

insert into app.ticket_links (ticket_id, token_hash, expires_at)
select '20000000-0000-0000-0000-000000000000', sha256(convert_to(v.name, 'UTF8')), now() - v.expired
from (values ('long-gone', interval '366 days'), ('expired', interval '364 days'),
  ('usable', interval '-1 day')) v (name, expired);

insert into app.workspace_creations (user_id, created_at)
values ('a0000000-0000-0000-0000-00000000000a', now() - interval '25 hours'),
  ('a0000000-0000-0000-0000-00000000000a', now() - interval '1 hour');

select lives_ok($$ select private.purge_old_data() $$, 'the purge runs');

select is((select array_agg(recipient order by recipient) from app.outbound_emails),
  array['late-sent@example.test', 'new-failed@example.test', 'old-pending@example.test'],
  'settled mail older than 30 days is gone; newer and pending mail stays');
select is((select count(*) from app.deleted_emails), 0::bigint,
  '... and no copy of it is left behind');
select is((select array_agg(title) from app.notifications), array['recent'],
  'notifications older than 90 days are gone, read or not');
select is((select count(*) from app.ticket_links), 2::bigint,
  'only the link that expired over a year ago is gone');
select ok(not exists (select 1 from app.ticket_links where token_hash = sha256(convert_to('long-gone', 'UTF8'))),
  '... that one');
select is((select count(*) from app.workspace_creations), 1::bigint,
  'workspace creations no limit counts are gone');

select lives_ok($$ select private.purge_old_data() $$, 'running it again is harmless');
select is((select count(*) from app.outbound_emails), 3::bigint, '... and deletes nothing more');

select * from finish();
rollback;
