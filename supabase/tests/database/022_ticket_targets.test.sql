-- Response targets and the clocks of a ticket: every company has the four
-- targets, members read their own and nobody else's, a ticket copies the
-- numbers for its priority and keeps them when the company's change, the
-- resolution clock pauses while the ticket is not open, and the first public
-- reply by staff answers it. Times are set explicitly because now() does not
-- move inside a test.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(55);

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- The constraint a statement violates, or its SQLSTATE when none is named.
create function tap.violates(stmt text) returns text language plpgsql as $$
declare c text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = constraint_name;
  return coalesce(nullif(c, ''), sqlstate);
end $$;
create function tap.hash_of(token text) returns bytea language sql as $$
  select sha256(convert_to(token, 'UTF8'))
$$;
grant execute on function tap.as_user(uuid, uuid), tap.violates(text), tap.hash_of(text) to public;

-- alice owns Acme and bob is its agent; carol owns Beta; dave is in no company;
-- erin is an Acme agent whose session was revoked (no session row).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.test',  now(), '{"name":"Dave"}'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.test',  now(), '{"name":"Erin"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now()),
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', now());

insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('e0000000-0000-0000-0000-00000000000e', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- Every company has the four targets -----------------------------------------------
select results_eq(
  $$ select priority, first_response_minutes, resolution_minutes from app.response_targets
     where organization_id = 'a0a00000-0000-0000-0000-000000000001'
     order by first_response_minutes $$,
  $$ values ('urgent'::text, 60, 480), ('high', 240, 1440), ('normal', 480, 4320), ('low', 1440, 10080) $$,
  'a new company gets the four default targets');
select is((select count(*) from app.response_targets where organization_id = 'b0b00000-0000-0000-0000-000000000002'),
  4::bigint, '... and so does every other company, however it was inserted');

-- Who reads them ---------------------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.response_targets), 4::bigint, 'an agent reads the targets of their company');
select is((select count(distinct organization_id) from app.response_targets),
  1::bigint, '... and of no other');
select is(tap.violates($$ insert into app.response_targets values ('a0a00000-0000-0000-0000-000000000001', 'low', 1, 2) $$),
  '42501', 'nobody adds a target by hand');
select is(tap.violates($$ delete from app.response_targets $$), '42501', '... or removes one');
reset role;
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is((select count(distinct organization_id) from app.response_targets where organization_id = 'a0a00000-0000-0000-0000-000000000001'),
  0::bigint, 'another company cannot read them');
reset role;
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.response_targets), 0::bigint, 'someone in no company reads none');
reset role;
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-0000000000ee');
select is((select count(*) from app.response_targets), 0::bigint, 'a revoked session reads none');
reset role;

-- A ticket copies the targets of its priority ---------------------------------------------
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, created_at) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test', '2026-01-05 09:00+00');
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds from app.tickets where number = 1 $$,
  $$ values (28800, 259200) $$,
  'a new ticket is normal and copies the normal targets (8 hours, 72 hours)');
select is((select first_response_due_at from app.tickets where number = 1), '2026-01-05 17:00+00'::timestamptz,
  'its first reply is due 8 hours after it was filed');
select is((select resolution_due_at from app.tickets where number = 1), '2026-01-08 09:00+00'::timestamptz,
  '... and its resolution 72 hours after');
select results_eq(
  $$ select status, paused_since, paused_seconds, resolved_at, first_responded_at from app.tickets where number = 1 $$,
  $$ values ('open'::text, null::timestamptz, 0, null::timestamptz, null::timestamptz) $$,
  'it is open, running, not resolved and not answered');

-- A new priority brings the numbers for that priority --------------------------------------
update app.tickets set priority = 'urgent' where number = 1;
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds from app.tickets where number = 1 $$,
  $$ values (3600, 28800) $$, 'raising the priority copies the urgent targets');
select is((select first_response_due_at from app.tickets where number = 1), '2026-01-05 10:00+00'::timestamptz,
  '... and the first reply is due an hour after the ticket was filed');
select is((select resolution_due_at from app.tickets where number = 1), '2026-01-05 17:00+00'::timestamptz,
  '... and the resolution 8 hours after');
select is(tap.violates($$ update app.tickets set priority = 'critical' where number = 1 $$),
  'tickets_priority_check', 'a priority that does not exist is still refused by the table');
select is((select priority from app.tickets where number = 1), 'urgent', '... and changes nothing');

-- Editing the company's targets leaves tickets alone ----------------------------------------
update app.response_targets set first_response_minutes = 30, resolution_minutes = 60
where organization_id = 'a0a00000-0000-0000-0000-000000000001' and priority = 'urgent';
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds from app.tickets where number = 1 $$,
  $$ values (3600, 28800) $$, 'a ticket keeps the numbers it copied when the company changes its targets');
update app.tickets set priority = 'high' where number = 1;
update app.tickets set priority = 'urgent' where number = 1;
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds from app.tickets where number = 1 $$,
  $$ values (1800, 3600) $$, '... and takes the new ones when its priority changes');
select is(tap.violates($$ update app.response_targets set first_response_minutes = 9999
  where organization_id = 'a0a00000-0000-0000-0000-000000000001' and priority = 'urgent' $$),
  'response_targets_first_before_resolution', 'a first reply cannot be due after the resolution');
select is(tap.violates($$ update app.response_targets set first_response_minutes = 0
  where organization_id = 'a0a00000-0000-0000-0000-000000000001' and priority = 'urgent' $$),
  'response_targets_first_response_range', 'a target of zero minutes is refused');
select is(tap.violates($$ update app.response_targets set resolution_minutes = 43201
  where organization_id = 'a0a00000-0000-0000-0000-000000000001' and priority = 'urgent' $$),
  'response_targets_resolution_range', '... and one over 30 days');
select is(tap.violates($$ insert into app.response_targets values ('a0a00000-0000-0000-0000-000000000001', 'urgent', 1, 2) $$),
  'response_targets_organization_id_priority_pk', 'a company has one row for each priority');
update app.response_targets set first_response_minutes = 60, resolution_minutes = 480
where organization_id = 'a0a00000-0000-0000-0000-000000000001' and priority = 'urgent';

-- Pause and resume ---------------------------------------------------------------------------
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, created_at) values
  ('a7000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 3, 'Invoice question', 'Quinn', 'quinn@example.test', '2026-01-05 09:00+00');

update app.tickets set status = 'pending' where number = 3;
select is((select paused_since from app.tickets where number = 3), now(), 'leaving open starts a pause');
select is((select resolution_due_at from app.tickets where number = 3), '2026-01-08 09:00+00'::timestamptz,
  '... which does not move the due time yet');
select is((select paused_seconds from app.tickets where number = 3), 0, '... and adds nothing yet');

-- Pretend the ticket has been waiting for two hours.
update app.tickets set paused_since = now() - interval '2 hours' where number = 3;
update app.tickets set status = 'pending' where number = 3;
select is((select paused_since from app.tickets where number = 3), now() - interval '2 hours',
  'saving the same status again does not restart the pause');
update app.tickets set status = 'resolved' where number = 3;
select is((select paused_since from app.tickets where number = 3), now() - interval '2 hours',
  'going from waiting to resolved keeps the pause going');
select is((select resolved_at from app.tickets where number = 3), now(), '... and records when it was resolved');
update app.tickets set status = 'open' where number = 3;
select results_eq(
  $$ select paused_since, paused_seconds, resolved_at from app.tickets where number = 3 $$,
  $$ values (null::timestamptz, 7200, null::timestamptz) $$,
  'reopening ends the pause, adds the two hours and clears the resolution');
select is((select resolution_due_at from app.tickets where number = 3), '2026-01-08 11:00+00'::timestamptz,
  '... and the resolution is due two hours later');
select is((select first_response_due_at from app.tickets where number = 3), '2026-01-05 17:00+00'::timestamptz,
  'the first reply clock is not paused by any of this');

update app.tickets set status = 'pending' where number = 3;
update app.tickets set paused_since = now() - interval '1 hour' where number = 3;
update app.tickets set status = 'open' where number = 3;
select is((select paused_seconds from app.tickets where number = 3), 10800, 'a second pause adds to the first');
select is((select resolution_due_at from app.tickets where number = 3), '2026-01-08 12:00+00'::timestamptz,
  '... and the resolution is due three hours later than its target');

update app.tickets set status = 'pending' where number = 3;
update app.tickets set paused_since = now() - interval '1 hour' where number = 3;
update app.tickets set priority = 'high' where number = 3;
select results_eq(
  $$ select paused_since, paused_seconds, resolution_due_at from app.tickets where number = 3 $$,
  $$ values (now() - interval '1 hour', 10800, '2026-01-06 12:00+00'::timestamptz) $$,
  'a new priority while waiting keeps the pause and counts the time already waited');

update app.tickets set paused_since = now() - interval '30 minutes' where number = 3;
update app.tickets set status = 'open', priority = 'low' where number = 3;
select results_eq(
  $$ select paused_seconds, first_response_due_at, resolution_due_at from app.tickets where number = 3 $$,
  $$ values (12600, '2026-01-06 09:00+00'::timestamptz, '2026-01-12 12:30+00'::timestamptz) $$,
  'changing status and priority together leaves both clocks right');

-- The pause always agrees with the status -------------------------------------------------------
select is(tap.violates($$ update app.tickets set paused_since = now() where number = 3 $$),
  'tickets_pause_matches_status', 'an open ticket cannot be paused');
update app.tickets set status = 'pending' where number = 3;
select is(tap.violates($$ update app.tickets set paused_since = null where number = 3 $$),
  'tickets_pause_matches_status', '... and a waiting ticket cannot be running');
select is(tap.violates($$ update app.tickets set paused_seconds = -1 where number = 3 $$),
  'tickets_paused_seconds_check', 'waiting time cannot be negative');

insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, status, created_at) values
  ('a7000000-0000-0000-0000-000000000004', 'a0a00000-0000-0000-0000-000000000001', 4, 'Filed waiting', 'Rae', 'rae@example.test', 'pending', '2026-01-05 09:00+00'),
  ('a7000000-0000-0000-0000-000000000005', 'a0a00000-0000-0000-0000-000000000001', 5, 'Filed resolved', 'Sam', 'sam@example.test', 'resolved', '2026-01-05 09:00+00');
select results_eq(
  $$ select paused_since, resolved_at from app.tickets where number = 4 $$,
  $$ values ('2026-01-05 09:00+00'::timestamptz, null::timestamptz) $$,
  'a ticket inserted as waiting has been paused since it was filed');
select results_eq(
  $$ select paused_since, resolved_at from app.tickets where number = 5 $$,
  $$ values ('2026-01-05 09:00+00'::timestamptz, '2026-01-05 09:00+00'::timestamptz) $$,
  '... and one inserted as resolved was resolved when it was filed');

-- The first reply ------------------------------------------------------------------------------
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, created_at) values
  ('a7000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 6, 'Answered', 'Tia', 'tia@example.test', '2026-01-05 09:00+00');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body, created_at) values
  ('a7000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Tia', 'Hello', '2026-01-05 09:00+00');
select is((select first_responded_at from app.tickets where number = 6), null,
  'the customer''s own message does not answer the ticket');
insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body, is_internal, created_at) values
  ('a7000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Note to self', true, '2026-01-05 09:30+00');
select is((select first_responded_at from app.tickets where number = 6), null, 'nor does a private note');
insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body, created_at) values
  ('a7000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'On it', '2026-01-05 10:00+00');
select is((select first_responded_at from app.tickets where number = 6), '2026-01-05 10:00+00'::timestamptz,
  'a public reply by staff does, at the time of the reply');
insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body, created_at) values
  ('a7000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Fixed', '2026-01-05 11:00+00');
select is((select first_responded_at from app.tickets where number = 6), '2026-01-05 10:00+00'::timestamptz,
  'a later reply does not change it');

-- Through the functions the app calls ---------------------------------------------------------------
update app.organizations set next_ticket_number = 100 where slug = 'acme';
select private.submit_ticket('acme', 'Pat', 'pat@example.test', 'Through the form', 'Please help');
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds, first_response_due_at = created_at + interval '8 hours',
            resolution_due_at = created_at + interval '72 hours'
     from app.tickets where subject = 'Through the form' $$,
  $$ values (28800, 259200, true, true) $$,
  'a ticket filed through the public form has its clocks');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select private.post_message((select id from app.tickets where subject = 'Through the form'), 'We are looking', false);
reset role;
select results_eq(
  $$ select status, first_responded_at is not null, paused_since is not null from app.tickets where subject = 'Through the form' $$,
  $$ values ('pending'::text, true, true) $$,
  'an agent''s reply answers the ticket and waits for the customer');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select private.post_message((select id from app.tickets where subject = 'Through the form'), 'Just a note', true);
reset role;
select is((select status from app.tickets where subject = 'Through the form'), 'pending',
  'a private note does not touch the clocks');

insert into app.ticket_links (ticket_id, token_hash)
select id, tap.hash_of('form-link') from app.tickets where subject = 'Through the form';
update app.tickets set paused_since = now() - interval '90 minutes' where subject = 'Through the form';
set local role app_server;
select private.post_customer_reply(tap.hash_of('form-link'), 'Still broken');
reset role;
select results_eq(
  $$ select status, paused_since, paused_seconds, resolution_due_at = created_at + interval '72 hours 90 minutes'
     from app.tickets where subject = 'Through the form' $$,
  $$ values ('open'::text, null::timestamptz, 5400, true) $$,
  'the customer''s reply reopens the ticket and the 90 minutes of waiting stop counting');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ update app.tickets set status = 'resolved' where subject = 'Through the form' $$,
  'an agent resolves it');
reset role;
select results_eq(
  $$ select resolved_at, paused_since from app.tickets where subject = 'Through the form' $$,
  $$ values (now(), now()) $$, '... which stops the resolution clock');

-- Other companies are untouched ----------------------------------------------------------------------
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, created_at) values
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test', '2026-01-05 09:00+00');
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds from app.tickets
     where organization_id = 'b0b00000-0000-0000-0000-000000000002' $$,
  $$ values (28800, 259200) $$,
  'a ticket of another company copies that company''s own targets, not Acme''s edited ones');
select is((select count(*) from app.response_targets where organization_id = 'b0b00000-0000-0000-0000-000000000002'
  and first_response_minutes = 30), 0::bigint, 'Acme''s edit never reached Beta');

-- Who can run the trigger functions ----------------------------------------------------------------------
select is(
  (select count(*) from unnest(array['default_response_targets()', 'add_default_response_targets()', 'set_ticket_targets()', 'record_first_response()']) f
   cross join unnest(array['anon', 'authenticated', 'app_server', 'service_role']) r
   where has_function_privilege(r, 'private.' || f, 'execute')),
  0::bigint, 'no role the app uses can call the trigger functions');

select * from finish();
rollback;
