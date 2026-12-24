-- Announcing a missed target: the tickets whose clock is running past its due
-- time are announced once, to the assignee or, when nobody has the ticket, to
-- the company's owner and admins, and to nobody in another company; running the
-- job again announces nothing new.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(21);

-- pgTAP lives here, and some assertions run as app_server.
grant usage on schema extensions to app_server;

create schema tap;
grant usage on schema tap to public;

-- alice owns Acme, fay is its admin, bob and gus are its agents. carol owns Beta.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('f0000000-0000-0000-0000-00000000000f', 'fay@example.test',   now(), '{"name":"Fay"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('9a000000-0000-0000-0000-00000000009a', 'gus@example.test',   now(), '{"name":"Gus"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('f0000000-0000-0000-0000-00000000000f', 'a0a00000-0000-0000-0000-000000000001', 'admin'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('9a000000-0000-0000-0000-00000000009a', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- Normal tickets: first reply due 8 hours after filing, resolution after 72.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, assignee_id, created_at) values
  -- 1: Bob's, unanswered, first reply 2 hours late
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Bob''s late one', 'Pat', 'pat@example.test', 'b0000000-0000-0000-0000-00000000000b', now() - interval '10 hours'),
  -- 2: nobody's, unanswered, first reply 2 hours late
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Nobody''s late one', 'Pat', 'pat@example.test', null, now() - interval '10 hours'),
  -- 3: answered in time, resolution not yet due
  ('a7000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 3, 'Answered in time', 'Pat', 'pat@example.test', null, now() - interval '10 hours'),
  -- 4: Gus's, answered, open, resolution 28 hours late
  ('a7000000-0000-0000-0000-000000000004', 'a0a00000-0000-0000-0000-000000000001', 4, 'Gus''s slow one', 'Pat', 'pat@example.test', '9a000000-0000-0000-0000-00000000009a', now() - interval '100 hours'),
  -- 5: waiting for the customer, long past its target, but the clock stopped
  ('a7000000-0000-0000-0000-000000000005', 'a0a00000-0000-0000-0000-000000000001', 5, 'Waiting for the customer', 'Pat', 'pat@example.test', null, now() - interval '100 hours'),
  -- 6: resolved long ago
  ('a7000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 6, 'Resolved', 'Pat', 'pat@example.test', null, now() - interval '200 hours'),
  -- 7: fresh
  ('a7000000-0000-0000-0000-000000000007', 'a0a00000-0000-0000-0000-000000000001', 7, 'Fresh', 'Pat', 'pat@example.test', null, now() - interval '1 hour'),
  -- 8: unanswered and late, but answered before the job gets to it
  ('a7000000-0000-0000-0000-000000000008', 'a0a00000-0000-0000-0000-000000000001', 8, 'Answered just late', 'Pat', 'pat@example.test', 'b0000000-0000-0000-0000-00000000000b', now() - interval '10 hours'),
  -- 9: another company's
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta''s late one', 'Rae', 'rae@example.test', null, now() - interval '10 hours');
update app.tickets set first_responded_at = created_at + interval '1 hour' where number in (3, 4, 5);
update app.tickets set status = 'pending' where number = 5;
update app.tickets set status = 'resolved' where number = 6;
update app.tickets set first_responded_at = now() where number = 8 and organization_id = 'a0a00000-0000-0000-0000-000000000001';

-- Who may run it ---------------------------------------------------------------------
select is(
  (select count(*) from unnest(array['anon', 'authenticated', 'service_role']) r
   where has_function_privilege(r, 'private.notify_missed_targets()', 'execute')),
  0::bigint, 'only app_server can run it');
select ok(has_function_privilege('app_server', 'private.notify_missed_targets()', 'execute'), '... and it can');

-- The first run -------------------------------------------------------------------------
set local role app_server;
select is(private.notify_missed_targets(), 5, 'the first run makes one notification for each person told');
reset role;

select results_eq(
  $$ select u.email::text, n.title, n.body from app.notifications n join auth.users u on u.id = n.user_id
     where n.title like '%overdue%' order by u.email::text, n.title $$,
  $$ values
    ('alice@example.test'::text, 'First reply overdue on #2'::text, 'The first reply to "Nobody''s late one" is overdue.'::text),
    ('bob@example.test', 'First reply overdue on #1', 'The first reply to "Bob''s late one" is overdue.'),
    ('carol@example.test', 'First reply overdue on #1', 'The first reply to "Beta''s late one" is overdue.'),
    ('fay@example.test', 'First reply overdue on #2', 'The first reply to "Nobody''s late one" is overdue.'),
    ('gus@example.test', 'Resolution overdue on #4', '"Gus''s slow one" was not resolved within its target.') $$,
  'the assignee is told, a ticket nobody has goes to the owner and the admin, and companies stay apart');
select is((select count(*) from app.notifications n where n.title like '%overdue%' and n.status = 'unread'),
  5::bigint, '... as unread notifications');
select is((select count(*) from app.notifications where title like '%overdue%' and user_id = 'b0000000-0000-0000-0000-00000000000b'),
  1::bigint, 'an agent is not told about tickets that are nobody''s');
select is(
  (select actions from app.notifications where title = 'First reply overdue on #1' and user_id = 'b0000000-0000-0000-0000-00000000000b'),
  '[{"id": "open", "href": "/dashboard/tickets/a7000000-0000-0000-0000-000000000001", "label": "Open ticket", "style": "primary"}]'::jsonb,
  'each notice links to its ticket');
select is((select count(*) from app.notifications where body like '%Waiting for the customer%'
  or body like '%Fresh%' or body like '%Resolved%' or body like '%Answered in time%'), 0::bigint,
  'tickets whose clock is stopped, finished, still in time or answered are not announced');
select is((select count(*) from app.notifications where title like '%overdue%' and body like '%Answered just late%'), 0::bigint,
  'a ticket answered before the job got to it is not announced');

select results_eq(
  $$ select number, first_response_breach_notified_at is not null, resolution_breach_notified_at is not null
     from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
       and (first_response_breach_notified_at is not null or resolution_breach_notified_at is not null) order by number $$,
  $$ values (1, true, false), (2, true, false), (4, false, true) $$,
  'each announced ticket is marked for the target that was announced, and for that one only');
select is((select count(*) from app.tickets where number = 4 and first_response_breach_notified_at is null),
  1::bigint, 'an answered ticket is not marked for its first reply');

-- Once ----------------------------------------------------------------------------------
set local role app_server;
select is(private.notify_missed_targets(), 0, 'running it again announces nothing');
reset role;
select is((select count(*) from app.notifications where title like '%overdue%'), 5::bigint,
  '... and adds no notification');

-- Raising the priority shortens the resolution target of ticket 1 to 8 hours, which
-- it has now passed: that target had not been announced, so it is, and the first
-- reply it was already announced for is not repeated.
update app.tickets set priority = 'urgent' where number = 1 and organization_id = 'a0a00000-0000-0000-0000-000000000001';
set local role app_server;
select is(private.notify_missed_targets(), 1, 'a target that a new priority has made overdue is announced');
reset role;
select is((select count(*) from app.notifications where title = 'Resolution overdue on #1' and user_id = 'b0000000-0000-0000-0000-00000000000b'),
  1::bigint, '... as a notice of its own, to the assignee');
select is((select count(*) from app.notifications where title = 'First reply overdue on #1'),
  2::bigint, 'the first reply it was announced for is not announced again (one for Bob, one for Beta''s own ticket #1)');
set local role app_server;
select is(private.notify_missed_targets(), 0, '... and nothing more is announced afterwards');
reset role;

-- A ticket that was waiting and is reopened too late is announced when its clock runs out
update app.tickets set status = 'open', paused_since = null, paused_seconds = 3600,
  resolution_due_at = now() - interval '1 second' where number = 5;
set local role app_server;
select is(private.notify_missed_targets(), 2, 'a waiting ticket that was reopened and is past due is announced to the owner and the admin');
reset role;
select is((select count(*) from app.notifications where title = 'Resolution overdue on #5'), 2::bigint,
  '... as nobody has the ticket');

-- Concurrent runs ---------------------------------------------------------------------------
select is(
  (select count(*) from app.tickets t
   where (t.first_response_breach_notified_at is null and t.first_responded_at is null and t.resolved_at is null and t.first_response_due_at <= now())
      or (t.resolution_breach_notified_at is null and t.status = 'open' and t.resolution_due_at <= now())),
  0::bigint, 'after a run nothing is left that the next run would announce');

-- The indexes the job relies on ------------------------------------------------------------------
select is(
  (select count(*) from pg_indexes where schemaname = 'app' and tablename = 'tickets'
   and indexname in ('tickets_first_response_due_idx', 'tickets_resolution_due_idx')),
  2::bigint, 'the two partial indexes that serve it exist');

select * from finish();
rollback;
