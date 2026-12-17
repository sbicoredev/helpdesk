-- Tickets and messages: staff read their own company's and nobody else's, no
-- user can create, edit or delete them here (018 covers the three columns of a
-- ticket that staff may change), and the table constraints hold the data to its
-- shape.
begin;
select plan(48);

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid, extra jsonb default '{}') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated') || extra)::text, true);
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
grant execute on function tap.as_user(uuid, uuid, jsonb), tap.as_anon(), tap.violates(text) to public;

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

-- Two Acme tickets and one Beta ticket, each with a customer message; the first
-- Acme ticket also has an agent's reply and a private note.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test');
insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body, is_internal) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', null, 'Pat', 'It is smoking.', false),
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Unplug it.', false),
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Pat is the CEO''s cousin.', true),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', null, 'Quinn', 'Why twice?', false),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', null, 'Rae', 'Hello Beta.', false);

-- Who reads what ------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select results_eq($$ select number from app.tickets order by number $$, $$ values (1), (2) $$,
  'the owner of Acme reads the tickets of Acme');
select is((select count(*) from app.tickets where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  '... and none of Beta''s');
select is((select count(*) from app.messages), 4::bigint,
  '... with their messages, the private note included');
select is((select count(*) from app.messages where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  '... and none of Beta''s');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.tickets), 2::bigint, 'an agent reads the tickets of the company too');
select is((select count(*) from app.messages where is_internal), 1::bigint, '... and its private notes');

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select results_eq($$ select subject from app.tickets $$, $$ values ('Beta only') $$,
  'the owner of Beta reads Beta''s ticket only');
select is((select count(*) from app.messages), 1::bigint, '... and its message only');
select is((select count(*) from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 0::bigint,
  '... a ticket of Acme is not there even when asked for by id');

select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.tickets), 0::bigint, 'someone in no company reads no tickets');
select is((select count(*) from app.messages), 0::bigint, '... and no messages');

select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.tickets), 0::bigint, 'a revoked session reads no tickets');
select is((select count(*) from app.messages), 0::bigint, '... and no messages');

select tap.as_anon();
select throws_ok($$ select * from app.tickets $$, '42501', null, 'anon cannot read tickets');
select throws_ok($$ select * from app.messages $$, '42501', null, 'anon cannot read messages');

-- Nobody writes what customers filed -------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 3, 'Mine', 'Me', 'me@example.test') $$), '42501',
  'even the owner cannot insert a ticket');
select is(tap.violates($$ update app.tickets set subject = 'Edited' $$), '42501', '... edit what the customer filed');
select is(tap.violates($$ delete from app.tickets $$), '42501', '... or delete one');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'a0000000-0000-0000-0000-00000000000a', 'Alice', 'Hi') $$), '42501',
  'nor insert a message, as themselves');
select is(tap.violates($$ update app.messages set body = 'edited' $$), '42501', '... edit a message');
select is(tap.violates($$ delete from app.messages $$), '42501', '... or delete one');

-- Constraints (as the table owner, which RLS and grants do not restrict) -------
reset role;
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 1, 'Again', 'Pat', 'pat@example.test') $$),
  'tickets_organization_id_number_unique', 'a number is used once per company');
select lives_ok($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('b0b00000-0000-0000-0000-000000000002', 2, 'Fine', 'Pat', 'pat@example.test') $$,
  '... and another company can use the same number');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 0, 'Zero', 'Pat', 'pat@example.test') $$),
  'tickets_number_check', 'numbers start at 1');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, '', 'Pat', 'pat@example.test') $$),
  'tickets_subject_plain', 'an empty subject is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, repeat('s', 151), 'Pat', 'pat@example.test') $$),
  'tickets_subject_plain', 'a subject over 150 characters is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, E'two\nlines', 'Pat', 'pat@example.test') $$),
  'tickets_subject_plain', 'a subject with a line break is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, ' padded ', 'Pat', 'pat@example.test') $$),
  'tickets_subject_plain', 'a subject with spaces around it is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Ok', repeat('n', 101), 'pat@example.test') $$),
  'tickets_requester_name_plain', 'a name over 100 characters is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Ok', E'Pat\r', 'pat@example.test') $$),
  'tickets_requester_name_plain', 'a name with a control character is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Ok', 'Pat', 'Pat@Example.Test') $$),
  'tickets_requester_email_format', 'an address with capitals is rejected: it is stored in lower case');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Ok', 'Pat', E'pat@example.test\nbcc: x@example.test') $$),
  'tickets_requester_email_format', 'an address with a line break is rejected');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Ok', 'Pat', 'not an address') $$),
  'tickets_requester_email_format', 'something that is not an address is rejected');
select is(tap.violates($$ update app.tickets set status = 'closed' where number = 1 and organization_id = 'a0a00000-0000-0000-0000-000000000001' $$),
  'tickets_status_check', 'a status that does not exist is rejected');
select is(tap.violates($$ update app.tickets set priority = 'critical' where number = 1 and organization_id = 'a0a00000-0000-0000-0000-000000000001' $$),
  'tickets_priority_check', 'a priority that does not exist is rejected');
select is((select status || '/' || priority from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'),
  'open/normal', 'a new ticket is open and normal');

select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', '') $$),
  'messages_body_length', 'an empty message is rejected');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', E' \n ') $$),
  'messages_body_length', 'a message of only white space is rejected');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', repeat('m', 5001)) $$),
  'messages_body_length', 'a message over 5000 characters is rejected');
select lives_ok($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', repeat('m', 4999) || E'\n' ) $$,
  '... but one of 5000 characters is fine, and may have line breaks');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body, is_internal)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', 'x', true) $$),
  'messages_customer_is_public', 'a customer cannot write a private note');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'b0000000-0000-0000-0000-00000000000b', 'Pat', 'x') $$),
  'messages_customer_is_public', 'a customer message cannot be attributed to a staff account');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'robot', 'Pat', 'x') $$),
  'messages_author_type_check', 'an author type that does not exist is rejected');
select is(tap.violates($$ insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
  values ('a7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Pat', 'x') $$),
  'messages_ticket_id_organization_id_fk', 'a message cannot name a company other than its ticket''s');

-- What goes when something else goes --------------------------------------------
delete from auth.users where id = 'b0000000-0000-0000-0000-00000000000b';
select results_eq(
  $$ select author_id, author_name from app.messages where body = 'Unplug it.' $$,
  $$ values (null::uuid, 'Bob'::text) $$,
  'when an agent''s account is deleted their messages stay, under their name');
delete from app.tickets where id = 'a7000000-0000-0000-0000-000000000002';
select is((select count(*) from app.messages where body = 'Why twice?'), 0::bigint,
  'deleting a ticket deletes its messages');
delete from app.organizations where id = 'a0a00000-0000-0000-0000-000000000001';
select is((select count(*) from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001')
  + (select count(*) from app.messages where organization_id = 'a0a00000-0000-0000-0000-000000000001'), 0::bigint,
  'deleting a company deletes its tickets and messages');
select is((select count(*) from app.tickets where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 2::bigint,
  '... and leaves another company''s alone');

select * from finish();
rollback;
