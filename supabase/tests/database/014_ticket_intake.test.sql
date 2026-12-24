-- How a request gets in: the public lookup, numbering per company, what is
-- stored, that a refused request leaves nothing behind (not even a used
-- number), and that only the server can run either function.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(38);

create schema tap;
grant usage on schema tap to public;
-- Lets the tests below call pgTAP while running as app_server.
grant usage on schema extensions to app_server;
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

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- Who may call them ---------------------------------------------------------
select is(
  (select count(*) from unnest(array['get_public_workspace(text)', 'submit_ticket(text, text, text, text, text, boolean)']) f
   where has_function_privilege('authenticated', 'private.' || f, 'execute')
      or has_function_privilege('anon', 'private.' || f, 'execute')
      or has_function_privilege('service_role', 'private.' || f, 'execute')),
  0::bigint, 'only app_server can run the public lookup and the ticket function');
select is(
  (select count(*) from unnest(array['get_public_workspace(text)', 'submit_ticket(text, text, text, text, text, boolean)']) f
   where has_function_privilege('app_server', 'private.' || f, 'execute')),
  2::bigint, '... and app_server can run both');
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', 'Hi', 'Hello') $$), '42501',
  'a signed-in staff member cannot call submit_ticket');
select tap.as_anon();
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', 'Hi', 'Hello') $$), '42501',
  'anon cannot call submit_ticket');
select is(tap.violates($$ select * from private.get_public_workspace('acme') $$), '42501',
  'anon cannot call the public lookup');
reset role;

-- The public lookup ----------------------------------------------------------
set local role app_server;
select results_eq($$ select * from private.get_public_workspace('acme') $$, $$ values ('Acme Support'::text) $$,
  'the lookup returns the company name for a slug');
select is_empty($$ select * from private.get_public_workspace('nobody') $$, '... and nothing for an unknown slug');
select is_empty($$ select * from private.get_public_workspace('ACME') $$, '... slugs are matched exactly');
select is(tap.violates($$ select count(*) from app.tickets $$), '42501',
  'app_server itself still cannot read tickets');
reset role;

-- Submitting -------------------------------------------------------------------
set local role app_server;
select lives_ok($$ select private.submit_ticket('acme', '  Pat Lee ', ' Pat@Example.Test ', '  Printer on fire  ', E'It is smoking.\n\nHelp!') $$,
  'a request is accepted');
select lives_ok($$ select private.submit_ticket('acme', 'Quinn', 'quinn@example.test', 'Invoice', 'Why twice?') $$,
  '... and a second one');
select lives_ok($$ select private.submit_ticket('beta', 'Rae', 'rae@example.test', 'Hello', 'Hello Beta') $$,
  '... and one for the other company');
reset role;

select results_eq(
  $$ select o.slug::text, t.number, t.subject, t.requester_name, t.requester_email, t.status, t.priority
     from app.tickets t join app.organizations o on o.id = t.organization_id order by o.slug, t.number $$,
  $$ values ('acme'::text, 1, 'Printer on fire'::text, 'Pat Lee'::text, 'pat@example.test'::text, 'open'::text, 'normal'::text),
            ('acme', 2, 'Invoice', 'Quinn', 'quinn@example.test', 'open', 'normal'),
            ('beta', 1, 'Hello', 'Rae', 'rae@example.test', 'open', 'normal') $$,
  'numbers run 1, 2 within a company and start again at 1 in another; text is trimmed and the address lower-cased');
select is((select next_ticket_number from app.organizations where slug = 'acme'), 3, 'the counter is ahead of the last number');
select results_eq(
  $$ select m.author_type, m.author_id, m.author_name, m.body, m.is_internal
     from app.messages m join app.tickets t on t.id = m.ticket_id
     where t.number = 1 and m.organization_id = 'a0a00000-0000-0000-0000-000000000001' $$,
  $$ values ('customer'::text, null::uuid, 'Pat Lee'::text, E'It is smoking.\n\nHelp!'::text, false) $$,
  'the first message is the customer''s, public, under their name, and kept as typed');
select is((select count(*) from app.messages), 3::bigint, 'each request made exactly one message');
select is((select count(*) from app.tickets t join app.messages m on m.ticket_id = t.id
           where m.created_at <> t.created_at), 0::bigint, '... created together with its ticket');

-- Refused requests leave nothing behind ---------------------------------------
set local role app_server;
select is(tap.violates($$ select private.submit_ticket('nobody', 'Pat', 'pat@example.test', 'Hi', 'Hello') $$), 'P0002',
  'an unknown company is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'not an address', 'Hi', 'Hello') $$),
  'tickets_requester_email_format', 'an address that is not one is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', E'pat@example.test\nbcc: x@example.test', 'Hi', 'Hello') $$),
  'tickets_requester_email_format', 'an address with a line break is refused');
select is(tap.violates($$ select private.submit_ticket('acme', '', 'pat@example.test', 'Hi', 'Hello') $$),
  'tickets_requester_name_plain', 'an empty name is refused');
select is(tap.violates($$ select private.submit_ticket('acme', '   ', 'pat@example.test', 'Hi', 'Hello') $$),
  'tickets_requester_name_plain', 'a name of only spaces is refused');
select is(tap.violates($$ select private.submit_ticket('acme', repeat('n', 101), 'pat@example.test', 'Hi', 'Hello') $$),
  'tickets_requester_name_plain', 'a name over 100 characters is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', repeat('s', 151), 'Hello') $$),
  'tickets_subject_plain', 'a subject over 150 characters is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', E'one\ntwo', 'Hello') $$),
  'tickets_subject_plain', 'a subject with a line break is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', 'Hi', '') $$),
  'messages_body_length', 'an empty message is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', 'Hi', E' \n\t ') $$),
  'messages_body_length', 'a message of only white space is refused');
select is(tap.violates($$ select private.submit_ticket('acme', 'Pat', 'pat@example.test', 'Hi', repeat('m', 5001)) $$),
  'messages_body_length', 'a message over 5000 characters is refused');
select lives_ok($$ select private.submit_ticket('acme', repeat('n', 100), 'pat@example.test', repeat('s', 150), repeat('m', 5000)) $$,
  'the largest allowed request is accepted');
reset role;
select is((select next_ticket_number from app.organizations where slug = 'acme'), 4,
  'the refused requests did not use numbers: only the last one moved the counter');
select is((select max(number) from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'), 3,
  '... so the numbers have no gaps');
select is((select count(*) from app.tickets), 4::bigint, 'no ticket was left behind by a refused request');
select is((select count(*) from app.messages), 4::bigint, '... and no message');

-- Staff see what came in, and only their company's ------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.tickets), 3::bigint, 'the owner of Acme reads the three Acme tickets');
select is((select count(*) from app.tickets where requester_email = 'rae@example.test'), 0::bigint, '... and not Beta''s');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select results_eq($$ select number, subject from app.tickets $$, $$ values (1, 'Hello') $$,
  'the owner of Beta reads only Beta''s ticket');
reset role;

-- A company counts its own tickets ----------------------------------------------------------
select is((select next_ticket_number from app.organizations where slug = 'beta'), 2,
  'Beta''s counter is not affected by Acme''s requests');
select is(has_table_privilege('authenticated', 'app.organizations', 'update'), false,
  'staff cannot write the counter: organizations has no update grant');

select * from finish();
rollback;
