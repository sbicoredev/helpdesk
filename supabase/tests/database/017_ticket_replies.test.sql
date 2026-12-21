-- How staff write into a conversation: the author and the company are the
-- caller's and cannot be chosen, a reply sets the status, a private note leaves
-- it alone, and a refused message changes nothing. Messages also keep the
-- ticket's latest activity up to date.
begin;
select plan(34);

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tap.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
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
grant execute on function tap.as_user(uuid, uuid), tap.as_anon(), tap.violates(text) to public;

-- alice owns Acme and bob is its agent. carol owns Beta. dave is in no company.
-- erin is an Acme agent whose session was revoked (she has no session row).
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

-- Two Acme tickets and one Beta ticket, each with the customer's first message.
-- The first Acme ticket was last active an hour ago.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', 'It is smoking.'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Quinn', 'Why twice?'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Rae', 'Hello Beta.');
update app.tickets set updated_at = now() - interval '1 hour'
where id = 'a7000000-0000-0000-0000-000000000001';

-- A reply -----------------------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Unplug it.', false) $$,
  'an agent replies to a ticket of their company');
select results_eq(
  $$ select author_type, author_id, author_name, body, is_internal from app.messages where body = 'Unplug it.' $$,
  $$ values ('agent', 'b0000000-0000-0000-0000-00000000000b'::uuid, 'Bob', 'Unplug it.', false) $$,
  'the reply is written by the caller, under their name, in the open');
select is((select organization_id from app.messages where body = 'Unplug it.'),
  'a0a00000-0000-0000-0000-000000000001'::uuid, '... in the company of the ticket');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'pending',
  'a reply with no status leaves the ticket waiting for the customer');
select is((select updated_at from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), now(),
  '... and counts as the latest activity of the ticket');

select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'All done.', false, 'resolved') $$,
  'a reply can name the status the ticket is left in');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'resolved',
  '... which it takes');

-- A private note -----------------------------------------------------------------
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Pat is the CEO''s cousin.', true) $$,
  'an agent adds a private note');
select is((select is_internal from app.messages where body = 'Pat is the CEO''s cousin.'), true,
  '... which is stored as private');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'resolved',
  'a note leaves the status alone');
select throws_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'x', true, 'open') $$,
  '22023', null, 'a note that names a status is refused');

-- Who the author is -------------------------------------------------------------
reset role;
update app.profiles set name = '' where id = 'a0000000-0000-0000-0000-00000000000a';
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000002', 'Checking.', false) $$,
  'an owner replies too');
select is((select author_name from app.messages where body = 'Checking.'), 'alice',
  'a caller whose profile has no name is shown by the first part of their address');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'a0000000-0000-0000-0000-00000000000a', 'Alice', 'Written as Alice') $$),
  '42501', 'an agent cannot insert a message as a colleague');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', 'Written as Pat') $$),
  '42501', '... or as the customer');

-- Whose tickets -------------------------------------------------------------------
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'From Beta', false) $$,
  'P0002', null, 'a ticket of another company is not there to reply to');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.post_message('b7000000-0000-0000-0000-000000000001', 'From Acme', true) $$,
  'P0002', null, '... nor to add a note to, in either direction');
select throws_ok($$ select private.post_message('a7000000-0000-0000-0000-0000000000ff', 'Nobody home', false) $$,
  'P0002', null, 'a ticket that does not exist is not there either');

select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'No company', false) $$,
  '42501', null, 'someone in no company cannot reply');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Revoked', false) $$,
  '42501', null, 'a revoked session cannot reply');
select tap.as_anon();
select throws_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Anonymous', false) $$,
  '42501', null, 'anon cannot reach the function');

-- A refused message changes nothing ----------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000002', '', false) $$),
  'messages_body_length', 'an empty message is refused');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000002', E' \n ', true) $$),
  'messages_body_length', 'so is one of only white space, even as a note');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000002', repeat('m', 5001), false) $$),
  'messages_body_length', 'so is one over 5000 characters');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000002', 'Hi', false, 'closed') $$),
  'tickets_status_check', 'a status that does not exist is refused');
select is((select count(*) from app.messages where ticket_id = 'a7000000-0000-0000-0000-000000000002'), 2::bigint,
  'none of them stored a message: only the first one and the reply of alice are there');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), 'pending',
  '... or changed a status: the ticket is as alice''s reply left it');

-- What the customer sees ---------------------------------------------------------
reset role;
create temp table link as select private.issue_ticket_link('a7000000-0000-0000-0000-000000000001') as token;
select is(
  (select count(*) from jsonb_array_elements(
     private.get_ticket_thread(sha256(convert_to((select token from link), 'UTF8'))) -> 'messages') m
   where m ->> 'body' = 'Unplug it.' and m ->> 'authorType' = 'agent' and m ->> 'authorName' = 'Bob'),
  1::bigint, 'the customer sees the reply on their ticket page, under the agent''s name');
select is(
  (select count(*) from jsonb_array_elements(
     private.get_ticket_thread(sha256(convert_to((select token from link), 'UTF8'))) -> 'messages') m
   where m ->> 'body' like 'Pat is the CEO%'),
  0::bigint, '... and never the private note');

-- Latest activity ------------------------------------------------------------------
update app.tickets set updated_at = now() - interval '1 hour'
where id = 'a7000000-0000-0000-0000-000000000002';
insert into app.messages (ticket_id, organization_id, author_type, author_name, body, created_at)
values ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Quinn', 'Old news', now() - interval '1 day');
select is((select updated_at from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), now() - interval '1 hour',
  'a message dated before the latest activity does not move a ticket back');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
values ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Quinn', 'Fresh news');
select is((select updated_at from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), now(),
  'a customer''s message moves the ticket up, by whatever route it was written');

-- Grants -------------------------------------------------------------------------
select is(has_function_privilege('authenticated', 'private.post_message(uuid, text, boolean, text, uuid[])', 'execute'), true,
  'signed-in users can post a message');
select is(
  (select count(*) from unnest(array['anon', 'app_server']) r
   where has_function_privilege(r, 'private.post_message(uuid, text, boolean, text, uuid[])', 'execute')),
  0::bigint, 'anon and app_server cannot');
select is(has_function_privilege('authenticated', 'private.touch_ticket_on_message()', 'execute'), false,
  'nobody calls the activity trigger directly');

select * from finish();
rollback;
