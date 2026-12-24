-- The mail outbox: handing out due mail, the lease and backoff, the retry
-- limit, the per-company and daily caps, and who may touch any of it.
-- now() is frozen inside a transaction, so every time below is exact.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(48);

insert into app.organizations (name, slug) values
  ('Acme', 'acme'), ('Beta', 'beta'), ('Gamma', 'gamma'), ('Delta', 'delta'), ('Eps', 'eps');

create function pg_temp.queue(slug text, n integer, who text default 'to') returns void
language sql as $$
  insert into app.outbound_emails (organization_id, kind, recipient)
  select (select id from app.organizations where organizations.slug = queue.slug), 'invitation',
         who || i || '@example.test'
  from generate_series(1, n) i
$$;

-- Handing out mail ----------------------------------------------------------
select pg_temp.queue('acme', 1, 'one');
select is((select count(*) from private.claim_due_emails(10)), 1::bigint, 'a due mail is handed out');
select is((select attempts from app.outbound_emails where recipient = 'one1@example.test'), 1,
  '... counted as one attempt');
select is((select next_attempt_at from app.outbound_emails where recipient = 'one1@example.test'),
  now() + interval '2 minutes', '... and not due again for 2 minutes');
select is((select count(*) from private.claim_due_emails(10)), 0::bigint,
  'a mail that is being sent is not handed out a second time');

update app.outbound_emails set next_attempt_at = now() where recipient = 'one1@example.test';
select results_eq($$ select recipient, kind, attempts, organization_name from private.claim_due_emails(10) $$,
  $$ values ('one1@example.test', 'invitation', 2, 'Acme') $$,
  'a mail whose lease ran out comes back with the company name and its new attempt count');
select is((select next_attempt_at from app.outbound_emails where recipient = 'one1@example.test'),
  now() + interval '4 minutes', 'the second backoff is 4 minutes');

update app.outbound_emails set next_attempt_at = now() where recipient = 'one1@example.test';
select is((select count(*) from private.claim_due_emails(10)), 1::bigint, 'the third attempt is handed out');
select is((select next_attempt_at from app.outbound_emails where recipient = 'one1@example.test'),
  now() + interval '8 minutes', '... with an 8 minute backoff');

-- Settling -----------------------------------------------------------------------
select private.mark_email_failed((select id from app.outbound_emails where recipient = 'one1@example.test'), 'HTTP 503');
select is((select status from app.outbound_emails where recipient = 'one1@example.test'), 'pending',
  'a failure before the fifth attempt leaves the mail pending');
select is((select last_error from app.outbound_emails where recipient = 'one1@example.test'), 'HTTP 503',
  '... with the reason');
select is((select next_attempt_at from app.outbound_emails where recipient = 'one1@example.test'),
  now() + interval '8 minutes', '... and the backoff it already has');

update app.outbound_emails set attempts = 5 where recipient = 'one1@example.test';
select private.mark_email_failed((select id from app.outbound_emails where recipient = 'one1@example.test'), repeat('x', 500));
select is((select status from app.outbound_emails where recipient = 'one1@example.test'), 'failed',
  'a failure on the fifth attempt is final');
select is((select char_length(last_error) from app.outbound_emails where recipient = 'one1@example.test'), 200,
  '... and the stored reason is cut to 200 characters');
update app.outbound_emails set next_attempt_at = now() where recipient = 'one1@example.test';
select is((select count(*) from private.claim_due_emails(10)), 0::bigint, 'a failed mail is never handed out again');
select private.mark_email_sent((select id from app.outbound_emails where recipient = 'one1@example.test'));
select is((select status from app.outbound_emails where recipient = 'one1@example.test'), 'failed',
  'a failed mail cannot be marked as sent afterwards');

select pg_temp.queue('acme', 1, 'two');
select private.claim_due_emails(1);
select private.mark_email_sent((select id from app.outbound_emails where recipient = 'two1@example.test'));
select results_eq($$ select status, sent_at, last_error from app.outbound_emails where recipient = 'two1@example.test' $$,
  $$ values ('sent'::text, now(), null::text) $$, 'a delivered mail is marked sent, with the time');
update app.outbound_emails set next_attempt_at = now() where recipient = 'two1@example.test';
select is((select count(*) from private.claim_due_emails(10)), 0::bigint, 'a sent mail is never handed out again');

select pg_temp.queue('acme', 1, 'three');
select private.claim_due_emails(1);
select private.mark_email_failed((select id from app.outbound_emails where recipient = 'three1@example.test'), 'HTTP 500');
select private.mark_email_sent((select id from app.outbound_emails where recipient = 'three1@example.test'));
select is((select status from app.outbound_emails where recipient = 'three1@example.test'), 'sent',
  'a mail that failed once and then went through ends up sent, without the old error');
select is((select last_error from app.outbound_emails where recipient = 'three1@example.test'), null,
  '... the old error is cleared');

-- A last attempt that never reported back --------------------------------------
select pg_temp.queue('acme', 1, 'lost');
update app.outbound_emails set attempts = 5, next_attempt_at = now() where recipient = 'lost1@example.test';
select is((select count(*) from private.claim_due_emails(10)), 0::bigint,
  'a mail past its fifth attempt is not handed out again');
select results_eq($$ select status, last_error from app.outbound_emails where recipient = 'lost1@example.test' $$,
  $$ values ('failed'::text, 'no result recorded'::text) $$, '... it is closed as failed');

-- Order and limit --------------------------------------------------------------
delete from app.outbound_emails;
delete from app.deleted_emails; -- deleted mail still counts, so start clean
insert into app.outbound_emails (organization_id, kind, recipient, next_attempt_at) values
  ((select id from app.organizations where slug = 'acme'), 'invitation', 'late@example.test', now() - interval '1 minute'),
  ((select id from app.organizations where slug = 'acme'), 'invitation', 'early@example.test', now() - interval '1 hour'),
  ((select id from app.organizations where slug = 'acme'), 'invitation', 'future@example.test', now() + interval '1 hour');
select results_eq($$ select recipient from private.claim_due_emails(1) $$, $$ values ('early@example.test') $$,
  'the mail that has waited longest goes first');
select results_eq($$ select recipient from private.claim_due_emails(10) $$, $$ values ('late@example.test') $$,
  'a mail that is not due yet is left alone');
select is((select count(*) from private.claim_due_emails(0)), 0::bigint, 'a limit of zero hands out nothing');
select is((select count(*) from private.claim_due_emails(-5)), 0::bigint, 'a negative limit hands out nothing');

-- Caps ---------------------------------------------------------------------
delete from app.outbound_emails;
delete from app.deleted_emails; -- deleted mail still counts, so start clean
select pg_temp.queue('acme', 60, 'a');
select pg_temp.queue('beta', 10, 'b');
select is((select count(*) from private.claim_due_emails(100)), 60::bigint,
  'one company gets 50 and the others still get theirs');
select is((select count(*) from private.claim_due_emails(100) where organization_name = 'Acme'), 0::bigint,
  'a company over its 50 gets nothing more while those are in flight or delivered');
update app.outbound_emails set status = 'sent', sent_at = now() where status = 'pending' and attempts > 0;
select is((select count(*) from private.claim_due_emails(100)), 0::bigint,
  'delivered mail keeps counting against the company');
update app.outbound_emails set sent_at = now() - interval '25 hours' where status = 'sent' and recipient like 'a%';
select is((select count(*) from private.claim_due_emails(100)), 10::bigint,
  'mail delivered more than 24 hours ago stops counting: the 10 that were waiting go out');

delete from app.outbound_emails;
delete from app.deleted_emails; -- deleted mail still counts, so start clean
select pg_temp.queue('acme', 50, 'a');
select pg_temp.queue('beta', 50, 'b');
select pg_temp.queue('gamma', 50, 'g');
select pg_temp.queue('delta', 50, 'd');
select pg_temp.queue('eps', 50, 'e');
-- Make the choice of the 200 certain: Eps is the company that has waited least.
update app.outbound_emails set next_attempt_at = now() - interval '1 minute' where recipient not like 'e%';
select is((select count(*) from private.claim_due_emails(500)), 200::bigint, 'no more than 200 are handed out in total');
select is((select count(*) from private.claim_due_emails(500)), 0::bigint, '... and then nothing, until some of them age out');
update app.outbound_emails set status = 'sent', sent_at = now() - interval '23 hours' where status = 'pending' and attempts > 0;
select is((select count(*) from private.claim_due_emails(500)), 0::bigint, 'mail delivered 23 hours ago still counts');
update app.outbound_emails set sent_at = now() - interval '25 hours' where status = 'sent' and recipient like 'a%';
select is((select count(*) from private.claim_due_emails(500)), 50::bigint, 'room appears as the oldest mail passes 24 hours');

-- A mail that is waiting on its backoff is not the same as one nobody took ---
delete from app.outbound_emails;
delete from app.deleted_emails; -- deleted mail still counts, so start clean
select pg_temp.queue('acme', 50, 'a');
select private.claim_due_emails(50);
select pg_temp.queue('acme', 1, 'extra');
select is((select count(*) from private.claim_due_emails(5)), 0::bigint,
  'mail waiting for a retry keeps its place in the company''s 50');

-- Who may do this ------------------------------------------------------------
delete from app.outbound_emails;
delete from app.deleted_emails; -- deleted mail still counts, so start clean
select pg_temp.queue('acme', 1, 'role');

-- pgTAP's own functions live in `extensions`, which app_server cannot use.
grant usage on schema extensions to app_server;
grant execute on all functions in schema extensions to app_server;
set local role app_server;
select is((select count(*) from private.claim_due_emails(5)), 1::bigint, 'app_server hands out mail');
select lives_ok($$ select private.mark_email_sent((select 'a0000000-0000-0000-0000-00000000000a'::uuid)) $$,
  'app_server settles mail');
select throws_ok($$ select count(*) from app.outbound_emails $$, '42501', null,
  'app_server cannot read the outbox table');
reset role;

set local role authenticated;
select throws_ok($$ select * from private.claim_due_emails(5) $$, '42501', null, 'authenticated cannot hand out mail');
select throws_ok($$ select private.mark_email_sent(gen_random_uuid()) $$, '42501', null, 'authenticated cannot mark mail as sent');
select throws_ok($$ select private.mark_email_failed(gen_random_uuid(), 'x') $$, '42501', null, 'authenticated cannot mark mail as failed');
select throws_ok($$ select count(*) from app.outbound_emails $$, '42501', null, 'authenticated cannot read the outbox');
select throws_ok($$ insert into app.outbound_emails (organization_id, kind, recipient) values (gen_random_uuid(), 'invitation', 'x@example.test') $$,
  '42501', null, 'authenticated cannot queue mail directly');
reset role;

set local role anon;
select throws_ok($$ select * from private.claim_due_emails(5) $$, '42501', null, 'anon cannot hand out mail');
select throws_ok($$ select count(*) from app.outbound_emails $$, '42501', null, 'anon cannot read the outbox');
reset role;

-- Constraints and cleanup ------------------------------------------------------
select throws_ok($$ insert into app.outbound_emails (organization_id, kind, recipient)
  values ((select id from app.organizations where slug = 'acme'), 'newsletter', 'x@example.test') $$,
  '23514', null, 'only known kinds of mail can be queued');
select throws_ok($$ insert into app.outbound_emails (organization_id, kind, recipient)
  values ((select id from app.organizations where slug = 'acme'), 'invitation', 'x') $$,
  '23514', null, 'a recipient has to look like an address in length');

delete from app.organizations where slug = 'acme';
select is((select count(*) from app.outbound_emails e where not exists (select 1 from app.organizations o where o.id = e.organization_id)),
  0::bigint, 'deleting a company takes its queued mail with it');
select is((select count(*) from app.outbound_emails where recipient = 'role1@example.test'), 0::bigint, '... including mail still waiting');

select * from finish();
rollback;
