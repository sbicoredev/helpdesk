-- The mail a customer gets for a reply: queued by the message itself, only for
-- a public reply by staff, to the ticket's own address, and handed out with a
-- link of its own but without the text of the reply.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(27);

create schema tap;
grant usage on schema tap to public;
grant usage on schema extensions to app_server;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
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

-- alice owns Acme and bob is its agent. carol owns Beta.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into auth.sessions (id, user_id, created_at) values
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

set local role app_server;
select private.submit_ticket('acme', 'Pat', 'Pat@Example.TEST', 'Printer on fire', 'It is smoking.');
select private.submit_ticket('beta', 'Rae', 'rae@example.test', 'Beta only', 'Hello Beta.');
reset role;
-- Only the mail of replies is under test: the confirmations are out of the way.
delete from app.outbound_emails where kind = 'ticket_confirmation';

-- Who may run the trigger function ----------------------------------------------
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role', 'app_server']) r
   where has_function_privilege(r, 'private.queue_reply_email()', 'execute')),
  0::bigint, 'nobody can run the function that queues a reply mail');

-- A reply queues one mail -------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select private.post_message(
  (select id from app.tickets where subject = 'Printer on fire'), 'Please unplug it.', false);
reset role;

select is((select count(*) from app.outbound_emails), 1::bigint, 'a reply queues one mail');
select results_eq(
  $$ select e.kind, e.recipient, o.slug, e.status, e.attempts
     from app.outbound_emails e join app.organizations o on o.id = e.organization_id $$,
  $$ values ('ticket_reply'::text, 'pat@example.test'::text, 'acme'::text, 'pending'::text, 0) $$,
  '... a ticket_reply for the ticket''s own address, from the ticket''s company, not yet sent');
select is(
  (select e.message_id from app.outbound_emails e),
  (select m.id from app.messages m where m.body = 'Please unplug it.'),
  '... that names the reply it carries');
select is(
  (select e.ticket_id from app.outbound_emails e),
  (select id from app.tickets where subject = 'Printer on fire'),
  '... and its ticket');

-- Nothing else queues a mail ------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select private.post_message(
  (select id from app.tickets where subject = 'Printer on fire'), 'Private: check the warranty', true);
reset role;
select is((select count(*) from app.outbound_emails), 1::bigint, 'a private note queues nothing');

select is(tap.violates($$ select private.post_message(
    (select id from app.tickets where subject = 'Printer on fire'), '   ', false) $$),
  'messages_body_length', 'a refused reply is refused');
select is((select count(*) from app.outbound_emails), 1::bigint, '... and queues nothing');

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.post_message(
    (select id from app.tickets where subject = 'Printer on fire'), 'Hello from Beta', false) $$),
  'P0002', 'an agent of another company cannot reply to the ticket');
reset role;
select is((select count(*) from app.outbound_emails), 1::bigint, '... and queues nothing');

insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
select t.id, t.organization_id, 'customer', 'Pat', 'Still smoking.'
from app.tickets t where t.subject = 'Printer on fire';
select is((select count(*) from app.outbound_emails), 1::bigint,
  'a message from the customer queues nothing');

-- The mail goes to the ticket, whoever writes ---------------------------------------
update app.tickets set requester_email = 'pat.new@example.test' where subject = 'Printer on fire';
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select private.post_message(
  (select id from app.tickets where subject = 'Printer on fire'), 'Any luck?', false, 'open');
reset role;
select results_eq(
  $$ select e.recipient from app.outbound_emails e
     join app.messages m on m.id = e.message_id where m.body = 'Any luck?' $$,
  $$ values ('pat.new@example.test'::text) $$,
  'each reply goes to the address the ticket has when it is written');
select is((select count(*) from app.outbound_emails), 2::bigint, '... and every reply has its own mail');

-- What the table refuses --------------------------------------------------------------
select is(tap.violates($$ insert into app.outbound_emails (organization_id, kind, ticket_id, recipient)
    values ('a0a00000-0000-0000-0000-000000000001', 'ticket_reply',
            (select id from app.tickets where subject = 'Printer on fire'), 'x@example.test') $$),
  'outbound_emails_message_check', 'a reply mail must name its message');
select is(tap.violates($$ insert into app.outbound_emails (organization_id, kind, message_id, recipient)
    values ('a0a00000-0000-0000-0000-000000000001', 'ticket_reply',
            (select id from app.messages where body = 'Any luck?'), 'x@example.test') $$),
  'outbound_emails_ticket_check', 'a reply mail must name its ticket');

-- Handing the mail out ------------------------------------------------------------------
create temp table handed as select * from private.claim_due_emails(10);
grant select on handed to public;
-- The link of the mail for one reply, looked up while still the owner.
create temp table latest as
  select h.link_token from handed h
  join app.outbound_emails e on e.id = h.id
  join app.messages m on m.id = e.message_id
  where m.body = 'Any luck?';
grant select on latest to public;

select is((select count(*) from handed), 2::bigint, 'both reply mails are handed out');
select results_eq(
  $$ select distinct organization_name, ticket_number from handed $$,
  $$ values ('Acme Support'::text, 1) $$,
  '... with the company and the ticket number');
select ok((select bool_and(link_token ~ '^[A-Za-z0-9_-]{43}$') from handed),
  'each carries a link token');
select is((select count(distinct link_token) from handed), 2::bigint, '... a different one each');
select is(
  (select count(*) from handed h join app.ticket_links l on l.token_hash = tap.hash_of(h.link_token)),
  2::bigint, '... stored as a hash, like every other link');

set local role app_server;
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from latest)))->>'subject'),
  'Printer on fire', 'the link in a reply mail opens the ticket');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from latest)))::text like '%Private: check%'),
  false, '... without the private note that is not part of the conversation');
reset role;

-- No mail carries anything a person wrote ----------------------------------------------------
insert into app.outbound_emails (organization_id, kind, ticket_id, recipient)
select t.organization_id, 'ticket_confirmation', t.id, t.requester_email from app.tickets t where subject = 'Beta only';
insert into app.outbound_emails (organization_id, kind, recipient)
values ('a0a00000-0000-0000-0000-000000000001', 'invitation', 'lee@example.test');
select is(
  pg_get_function_result('private.claim_due_emails(integer)'::regprocedure),
  'TABLE(id uuid, kind text, recipient text, attempts integer, organization_name text, ticket_number integer, link_token text)',
  'what is handed out has no place for an author or a text');

-- Deleting ------------------------------------------------------------------------------------
select is((select count(*) from app.outbound_emails where kind = 'ticket_reply'), 2::bigint,
  'the reply mails are still there');
delete from app.messages where body = 'Any luck?';
select is((select count(*) from app.outbound_emails where kind = 'ticket_reply'), 1::bigint,
  'deleting a message deletes its mail');
delete from app.organizations where slug = 'acme';
select is((select count(*) from app.outbound_emails where kind = 'ticket_reply'), 0::bigint,
  'deleting a company deletes the mail of its replies');
select is((select count(*) from app.outbound_emails where recipient = 'rae@example.test'), 1::bigint,
  '... and leaves other companies alone');

select * from finish();
rollback;
