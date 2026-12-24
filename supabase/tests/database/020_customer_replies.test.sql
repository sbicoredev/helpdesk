-- How a customer writes into their ticket: the link is all they supply, so a
-- reply lands in that ticket as the customer and nowhere else; it reopens the
-- ticket and tells its assignee; and a link that is unknown, expired or revoked
-- writes nothing.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(36);

create schema tap;
grant usage on schema tap to public;
grant usage on schema extensions to app_server;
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
create function tap.link_for(ticket uuid, token text) returns void language sql as $$
  insert into app.ticket_links (ticket_id, token_hash) values (ticket, tap.hash_of(token))
$$;
grant execute on function tap.violates(text), tap.hash_of(text), tap.link_for(uuid, text) to public;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- Two Acme tickets (the first is Bob's) and one Beta ticket, each with the
-- customer's first message and a link.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
select t.id, t.organization_id, 'customer', t.requester_name, 'First message.' from app.tickets t;
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-link');
select tap.link_for('a7000000-0000-0000-0000-000000000002', 'quinn-link');
select tap.link_for('b7000000-0000-0000-0000-000000000001', 'rae-link');
update app.tickets set assignee_id = 'b0000000-0000-0000-0000-00000000000b', status = 'pending',
  updated_at = now() - interval '1 hour'
where id = 'a7000000-0000-0000-0000-000000000001';

-- Who may call it ------------------------------------------------------------------
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role']) r
   where has_function_privilege(r, 'private.post_customer_reply(bytea, text, uuid[])', 'execute')),
  0::bigint, 'only app_server can write a customer reply');
select ok(has_function_privilege('app_server', 'private.post_customer_reply(bytea, text, uuid[])', 'execute'),
  '... and it can');

-- A reply ----------------------------------------------------------------------------
set local role app_server;
select lives_ok($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'It is still smoking.') $$,
  'the link holder replies');
reset role;

select results_eq(
  $$ select author_type, author_id, author_name, is_internal, organization_id
     from app.messages where body = 'It is still smoking.' $$,
  $$ values ('customer'::text, null::uuid, 'Pat'::text, false, 'a0a00000-0000-0000-0000-000000000001'::uuid) $$,
  'the reply is written as the customer, under the name on the ticket, in the open, in its company');
select is((select ticket_id from app.messages where body = 'It is still smoking.'),
  'a7000000-0000-0000-0000-000000000001'::uuid, '... in the ticket the link belongs to');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'open',
  'a reply to a ticket that was waiting for the customer reopens it');
select ok((select updated_at > now() - interval '1 minute' from app.tickets
           where id = 'a7000000-0000-0000-0000-000000000001'),
  '... and counts as the latest activity');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), 'open',
  'another ticket of the same company is left alone');
select is((select count(*) from app.messages where ticket_id = 'a7000000-0000-0000-0000-000000000002'), 1::bigint,
  '... and gets no message');
select is((select count(*) from app.outbound_emails), 0::bigint,
  'a customer reply queues no mail');

-- It shows up on the ticket page and for the agents ---------------------------------------
set local role app_server;
select is((select jsonb_array_length(private.get_ticket_thread(tap.hash_of('pat-link'))->'messages')), 2,
  'the customer sees their reply in the thread');
reset role;

-- The assignee is told ------------------------------------------------------------------------
select results_eq(
  $$ select user_id, title, body, status from app.notifications where title like 'New reply%' $$,
  $$ values ('b0000000-0000-0000-0000-00000000000b'::uuid, 'New reply on #1'::text,
             'Pat replied to "Printer on fire".'::text, 'unread'::text) $$,
  'the assignee gets one unread notification, naming the ticket and the customer');
select is(
  (select actions from app.notifications where title like 'New reply%'),
  '[{"id": "open", "href": "/dashboard/tickets/a7000000-0000-0000-0000-000000000001", "label": "Open ticket", "style": "primary"}]'::jsonb,
  '... with a link to the ticket');
select is((select count(*) from app.notifications where title like 'New reply%' and user_id <> 'b0000000-0000-0000-0000-00000000000b'),
  0::bigint, 'nobody else is notified');
select is((select count(*) from app.notifications where body like '%still smoking%'), 0::bigint,
  'the notification does not carry what the customer wrote');

set local role app_server;
select private.post_customer_reply(tap.hash_of('quinn-link'), 'Hello?');
reset role;
select is((select count(*) from app.notifications where title like 'New reply%'), 1::bigint,
  'a ticket nobody has notifies nobody');
select is((select count(*) from app.messages where body = 'Hello?'), 1::bigint, '... and still takes the reply');

-- A resolved ticket reopens ----------------------------------------------------------------------
update app.tickets set status = 'resolved' where id = 'a7000000-0000-0000-0000-000000000002';
set local role app_server;
select private.post_customer_reply(tap.hash_of('quinn-link'), 'It happened again.');
reset role;
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), 'open',
  'a reply to a resolved ticket reopens it');

-- A ticket that is open stays open ------------------------------------------------------------------
set local role app_server;
select private.post_customer_reply(tap.hash_of('pat-link'), 'Another one.');
reset role;
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'open',
  'an open ticket stays open');
select is((select count(*) from app.notifications where title like 'New reply on #1'), 2::bigint,
  '... and every reply tells the assignee');

-- Links that do not work --------------------------------------------------------------------------
create temp table before as
  select (select count(*) from app.messages) as messages, (select count(*) from app.notifications) as notes,
         (select string_agg(id::text || status, ',' order by id) from app.tickets) as tickets;
grant select on before to public;

set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('A' || repeat('x', 42)), 'Hi') $$),
  'P0002', 'an unknown link is refused');
select is(tap.violates($$ select private.post_customer_reply(decode(repeat('00', 32), 'hex'), 'Hi') $$),
  'P0002', 'a made-up hash is refused');
reset role;

update app.ticket_links set expires_at = now() - interval '1 second' where token_hash = tap.hash_of('rae-link');
set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('rae-link'), 'Hi') $$),
  'P0002', 'an expired link is refused');
reset role;

update app.ticket_links set revoked_at = now() where token_hash = tap.hash_of('quinn-link');
set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('quinn-link'), 'Hi') $$),
  'P0002', 'a revoked link is refused');
reset role;

select ok(
  (select b.messages = (select count(*) from app.messages) and b.notes = (select count(*) from app.notifications)
          and b.tickets = (select string_agg(id::text || status, ',' order by id) from app.tickets)
   from before b),
  '... and none of them wrote a message, sent a notification or changed a ticket');

-- A link reaches only its own ticket ----------------------------------------------------------------
set local role app_server;
select private.post_customer_reply(tap.hash_of('pat-link'), 'Only for Acme.');
reset role;
select is((select count(*) from app.messages m join app.tickets t on t.id = m.ticket_id
           where m.body = 'Only for Acme.' and t.subject = 'Printer on fire'), 1::bigint,
  'a reply lands in the ticket of its link');
select is((select count(*) from app.messages where body = 'Only for Acme.'), 1::bigint,
  '... and in no other ticket');
select is((select count(*) from app.messages where ticket_id = 'b7000000-0000-0000-0000-000000000001'), 1::bigint,
  'the other company''s ticket has only its own first message');

-- What the table refuses ---------------------------------------------------------------------------
create temp table untouched as
  select (select count(*) from app.messages) as messages, (select count(*) from app.notifications) as notes;
grant select on untouched to public;

update app.tickets set status = 'pending' where id = 'a7000000-0000-0000-0000-000000000001';
set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), '   ') $$),
  'messages_body_length', 'a reply of white space is refused');
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), repeat('x', 5001)) $$),
  'messages_body_length', 'a reply over 5000 characters is refused');
select lives_ok($$ select private.post_customer_reply(tap.hash_of('pat-link'), repeat('x', 5000)) $$,
  'a reply of exactly 5000 characters is accepted');
reset role;

-- Only that last one went through, and the refused ones changed nothing.
select is((select count(*) from app.messages) - (select messages from untouched), 1::bigint,
  'the refused replies stored nothing');
select is((select count(*) from app.notifications) - (select notes from untouched), 1::bigint,
  '... and sent nothing');

-- Private notes stay private ------------------------------------------------------------------------
insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body, is_internal)
values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001',
        'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Private: check the warranty', true);
set local role app_server;
select is(
  (select private.get_ticket_thread(tap.hash_of('pat-link'))::text like '%Private: check%'),
  false, 'a customer who has replied still sees no private note');
reset role;

-- A customer cannot make an agent message -------------------------------------------------------------
select is((select count(*) from app.messages where author_type = 'agent' and author_id is null), 0::bigint,
  'no reply came out as an agent');
select is(
  (select count(*) from app.outbound_emails where kind = 'ticket_reply'), 0::bigint,
  'and no reply made a customer mail');

select * from finish();
rollback;
