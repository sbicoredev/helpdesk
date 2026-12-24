-- Taking a ticket's links back, and asking for a new one. Revoking is a member's
-- call, limited to their company's tickets. A new link can be asked for only
-- with a link that no longer works, goes only to the ticket's own address, and
-- is limited to three an hour for each ticket.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(44);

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
create function tap.link_for(ticket uuid, token text) returns void language sql as $$
  insert into app.ticket_links (ticket_id, token_hash) values (ticket, tap.hash_of(token))
$$;
grant execute on function tap.as_user(uuid, uuid), tap.violates(text), tap.hash_of(text), tap.link_for(uuid, text) to public;

-- alice owns Acme, bob and erin are its agents (erin's session was revoked: she
-- has no session row). carol owns Beta. dave is in no company.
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

-- Three Acme tickets (the third has no link at all) and one Beta ticket.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test'),
  ('a7000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 3, 'No links', 'Sam', 'sam@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
select t.id, t.organization_id, 'customer', t.requester_name, 'First message.' from app.tickets t;
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-link');
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-second-link');
select tap.link_for('a7000000-0000-0000-0000-000000000002', 'quinn-link');
select tap.link_for('b7000000-0000-0000-0000-000000000001', 'rae-link');
-- An old link of Pat's that ran out, and one that was revoked two days ago.
insert into app.ticket_links (ticket_id, token_hash, expires_at) values
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('pat-expired'), now() - interval '1 minute');
insert into app.ticket_links (ticket_id, token_hash, revoked_at) values
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('pat-revoked'), now() - interval '2 days');

-- Who may call what ---------------------------------------------------------------
select is(
  (select count(*) from unnest(array['anon', 'service_role', 'app_server']) r
   where has_function_privilege(r, 'private.revoke_ticket_links(uuid)', 'execute')),
  0::bigint, 'only a signed-in role can revoke links');
select ok(has_function_privilege('authenticated', 'private.revoke_ticket_links(uuid)', 'execute'),
  '... and it can');
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role']) r,
     unnest(array['private.get_unusable_link(bytea)', 'private.renew_ticket_link(bytea)']) f
   where has_function_privilege(r, f, 'execute')),
  0::bigint, 'only app_server can look up and renew a link');
select is((select pronargs::int from pg_proc where oid = 'private.renew_ticket_link(bytea)'::regprocedure),
  1, 'a renewal takes the link and nothing else, so no address can be named');

-- Revoking: who may, and whose tickets ---------------------------------------------
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000002') $$),
  '42501', 'someone in no company cannot revoke');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000002') $$),
  '42501', 'a member whose session was revoked cannot');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000002') $$),
  'P0002', 'another company''s ticket looks like none');
select is(tap.violates($$ select private.revoke_ticket_links('99999999-0000-0000-0000-000000000009') $$),
  'P0002', 'so does an id nobody has');
reset role;
select is((select count(*) from app.ticket_links where revoked_at is not null), 1::bigint,
  'none of that revoked anything but the link that was revoked already');

-- bob is an agent: any member may revoke.
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000001') $$,
  'an agent revokes the links of a ticket of their company');
select lives_ok($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000003') $$,
  'a ticket with no links is fine');
reset role;
select is(
  (select count(*) from app.ticket_links where ticket_id = 'a7000000-0000-0000-0000-000000000001' and revoked_at is null),
  0::bigint, 'every link of that ticket is revoked, expired or not');
select is(
  (select revoked_at from app.ticket_links where token_hash = tap.hash_of('pat-revoked')),
  now() - interval '2 days', 'a link that was revoked already keeps its time');
select is(
  (select count(*) from app.ticket_links where ticket_id <> 'a7000000-0000-0000-0000-000000000001' and revoked_at is not null),
  0::bigint, 'no other ticket was touched, in either company');

set local role app_server;
select is(private.get_ticket_thread(tap.hash_of('pat-link')), null, 'a revoked link shows no thread');
select isnt(private.get_ticket_thread(tap.hash_of('quinn-link')), null, '... while another ticket''s link still does');
reset role;

-- alice is the owner and revokes Acme's second ticket.
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000002') $$,
  'the owner revokes too');
reset role;
select is(
  (select count(*) from app.ticket_links where ticket_id = 'b7000000-0000-0000-0000-000000000001' and revoked_at is null),
  1::bigint, 'and Beta''s link is untouched');

-- Recognising a link that no longer works ----------------------------------------------
set local role app_server;
select is(private.get_unusable_link(tap.hash_of('pat-link')), 'Acme Support', 'a revoked link is recognised, by company name');
select is(private.get_unusable_link(tap.hash_of('pat-expired')), 'Acme Support', 'so is one that ran out');
select is(private.get_unusable_link(tap.hash_of('rae-link')), null, 'a link that works is not');
select is(private.get_unusable_link(tap.hash_of('nobody-made-this')), null, 'and neither is one nobody made');
select is(pg_typeof(private.get_unusable_link(tap.hash_of('pat-link')))::text, 'text',
  'the answer is a name and nothing more');

-- Asking for a new link ----------------------------------------------------------------
select is(tap.violates($$ select private.renew_ticket_link(tap.hash_of('rae-link')) $$), 'P0002',
  'a link that works needs no renewal');
select is(tap.violates($$ select private.renew_ticket_link(tap.hash_of('nobody-made-this')) $$), 'P0002',
  'an unknown link is refused the same way');
reset role;
select is((select count(*) from app.outbound_emails), 0::bigint, 'neither queued any mail');

set local role app_server;
select lives_ok($$ select private.renew_ticket_link(tap.hash_of('pat-link')) $$, 'a revoked link can be renewed');
select lives_ok($$ select private.renew_ticket_link(tap.hash_of('pat-expired')) $$, 'so can one that ran out');
select lives_ok($$ select private.renew_ticket_link(tap.hash_of('pat-revoked')) $$, '... up to three times an hour');
reset role;
select results_eq(
  $$ select kind, recipient, ticket_id, organization_id, status, message_id
     from app.outbound_emails where ticket_id = 'a7000000-0000-0000-0000-000000000001' order by created_at, id limit 1 $$,
  $$ values ('link_renewal'::text, 'pat@example.test'::text, 'a7000000-0000-0000-0000-000000000001'::uuid,
             'a0a00000-0000-0000-0000-000000000001'::uuid, 'pending'::text, null::uuid) $$,
  'each goes to the ticket''s own address, for its company');
select is((select count(*) from app.outbound_emails where kind = 'link_renewal'), 3::bigint, '... three of them');

set local role app_server;
select is(tap.violates($$ select private.renew_ticket_link(tap.hash_of('pat-link')) $$), 'ticket_link_renewal_limit',
  'a fourth within the hour is refused');
reset role;
select is((select count(*) from app.outbound_emails where kind = 'link_renewal'), 3::bigint, '... and queues nothing');

-- Each ticket has its own allowance.
set local role app_server;
select lives_ok($$ select private.renew_ticket_link(tap.hash_of('quinn-link')) $$, 'another ticket''s link is renewed');
reset role;
select is((select recipient from app.outbound_emails where ticket_id = 'a7000000-0000-0000-0000-000000000002'),
  'quinn@example.test', '... to that ticket''s address');

-- An hour later the allowance is back.
update app.outbound_emails set created_at = now() - interval '2 hours' where ticket_id = 'a7000000-0000-0000-0000-000000000001';
set local role app_server;
select lives_ok($$ select private.renew_ticket_link(tap.hash_of('pat-link')) $$, 'once the earlier ones are an hour old, a new one is queued');
reset role;

-- The mail and its link ---------------------------------------------------------------------
-- A link revoked after the mail was queued does not matter: the link is made
-- when the mail is handed out, and it is new.
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.revoke_ticket_links('a7000000-0000-0000-0000-000000000002') $$,
  'the links are revoked again while Quinn''s renewal is still waiting');
reset role;
create temp table handed as
  select * from private.claim_due_emails(20);
grant select on handed to public;
select is((select count(*) from handed where kind = 'link_renewal'), 5::bigint, 'five renewals are handed out');
select is(
  (select count(*) from handed where kind = 'link_renewal' and ticket_number is not null and link_token is not null
     and author_name is null and message_body is null),
  5::bigint, 'each with a ticket number and a link and nothing a person wrote');
select is((select count(distinct link_token) from handed), 5::bigint, 'the links differ');

set local role app_server;
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'quinn@example.test')))->>'subject'),
  'Invoice question', 'the new link opens the ticket, though its links were revoked since the mail was queued');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'quinn@example.test')))::text like '%quinn@%'),
  false, 'and still shows no address');
select is(private.get_ticket_thread(tap.hash_of('pat-link')), null, 'the old link stays closed');
reset role;
select is(
  (select count(*) from app.ticket_links l join app.tickets t on t.id = l.ticket_id
   where t.organization_id = 'b0b00000-0000-0000-0000-000000000002' and l.revoked_at is not null),
  0::bigint, 'nothing in Beta was ever revoked or renewed');

select * from finish();
rollback;
