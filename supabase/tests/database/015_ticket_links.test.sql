-- The private link of a ticket: the confirmation mail and its throttle, how a
-- link is made and stored, and what the page behind it may read.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(44);

create schema tap;
grant usage on schema tap to public;
-- Lets the tests below call pgTAP while running as app_server.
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
grant execute on function tap.violates(text) to public;
create function tap.hash_of(token text) returns bytea language sql as $$
  select sha256(convert_to(token, 'UTF8'))
$$;
grant execute on function tap.hash_of(text) to public;

insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');

-- Who may do what -------------------------------------------------------------
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role', 'app_server']) r
   where has_function_privilege(r, 'private.issue_ticket_link(uuid)', 'execute')),
  0::bigint, 'nobody can issue a link directly, the server included');
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role']) r
   where has_function_privilege(r, 'private.get_ticket_thread(bytea)', 'execute')),
  0::bigint, 'only app_server can read a thread by its link');
select ok(has_function_privilege('app_server', 'private.get_ticket_thread(bytea)', 'execute'),
  '... and it can');
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role', 'app_server']) r
   where has_table_privilege(r, 'app.ticket_links', 'select,insert,update,delete')),
  0::bigint, 'no role has any grant on the links table');
select ok((select relrowsecurity from pg_class where oid = 'app.ticket_links'::regclass),
  'row level security is on for the links table');
select is((select count(*) from pg_policies where schemaname = 'app' and tablename = 'ticket_links'),
  0::bigint, '... and there is no policy to open it');

-- The confirmation mail -----------------------------------------------------------
set local role app_server;
select private.submit_ticket('acme', 'Pat', '  Pat@Example.TEST ', 'Printer', 'It is on fire');
select private.submit_ticket('beta', 'Sam', 'sam@example.test', 'Invoice', 'Wrong total');
reset role;

select is((select count(*) from app.outbound_emails where kind = 'ticket_confirmation'), 2::bigint,
  'each ticket queues one confirmation mail');
select results_eq(
  $$ select e.recipient, t.number, o.slug from app.outbound_emails e
     join app.tickets t on t.id = e.ticket_id join app.organizations o on o.id = e.organization_id
     where e.kind = 'ticket_confirmation' order by o.slug $$,
  $$ values ('pat@example.test'::text, 1, 'acme'::text), ('sam@example.test', 1, 'beta') $$,
  '... to the lower-cased address, for that ticket, from that company');
select is((select count(*) from app.ticket_links), 0::bigint, 'no link exists before the mail is handed out');
select is(tap.violates($$ insert into app.outbound_emails (organization_id, kind, recipient)
    values ('a0a00000-0000-0000-0000-000000000001', 'ticket_confirmation', 'x@example.test') $$),
  'outbound_emails_ticket_check', 'a confirmation mail must name its ticket');

-- Handing the mail out issues the link ---------------------------------------------
create temp table handed as
  select * from private.claim_due_emails(10);
grant select on handed to public;

select is((select count(*) from handed), 2::bigint, 'both confirmations are handed out');
select results_eq(
  $$ select recipient, ticket_number, organization_name from handed order by recipient $$,
  $$ values ('pat@example.test'::text, 1, 'Acme Support'::text), ('sam@example.test', 1, 'Beta Desk') $$,
  '... with the ticket number and the company name');
select ok((select bool_and(link_token ~ '^[A-Za-z0-9_-]{43}$') from handed),
  'every token is 43 url-safe characters (32 random bytes)');
select is((select count(distinct link_token) from handed), 2::bigint, '... and they differ');
select is((select count(*) from app.ticket_links), 2::bigint, 'a link is stored for each');
select ok(not exists (select 1 from app.ticket_links l join handed h on l.token_hash = convert_to(h.link_token, 'UTF8')),
  'the stored value is not the token');
select is(
  (select count(*) from handed h join app.ticket_links l on l.token_hash = tap.hash_of(h.link_token)),
  2::bigint, '... it is the SHA-256 of the token');
select ok((select bool_and(l.expires_at = now() + interval '30 days' and l.revoked_at is null) from app.ticket_links l),
  'a link lasts 30 days and is not revoked');

-- A retried mail gets a new link; the first keeps working until it expires.
update app.outbound_emails set next_attempt_at = now() where kind = 'ticket_confirmation' and recipient = 'pat@example.test';
create temp table again as select * from private.claim_due_emails(10);
grant select on again to public;
select isnt((select link_token from again), (select link_token from handed where recipient = 'pat@example.test'),
  'a retry carries a new token');
select is((select count(*) from app.ticket_links l join app.tickets t on t.id = l.ticket_id
           where t.requester_email = 'pat@example.test'), 2::bigint, '... and both links exist');

-- Invitation mail is unchanged ------------------------------------------------------
insert into app.outbound_emails (organization_id, kind, recipient)
values ('a0a00000-0000-0000-0000-000000000001', 'invitation', 'lee@example.test');
select results_eq($$ select ticket_number, link_token from private.claim_due_emails(10) $$,
  $$ values (null::integer, null::text) $$, 'an invitation carries no ticket number and no token');

-- Reading a thread ------------------------------------------------------------------
insert into app.messages (ticket_id, organization_id, author_type, author_name, body, is_internal)
select t.id, t.organization_id, 'agent', 'Alice', 'Private: check the warranty', true
from app.tickets t where t.requester_email = 'pat@example.test';
insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
select t.id, t.organization_id, 'agent', 'Alice', 'We are on it'
from app.tickets t where t.requester_email = 'pat@example.test';

set local role app_server;
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))->>'subject'),
  'Printer', 'the link opens its ticket');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))->>'company'),
  'Acme Support', '... with the company name');
select is(
  (select jsonb_array_length(private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))->'messages')),
  2, '... and the customer and agent messages');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))::text like '%Private%'),
  false, 'a private note never comes back');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(
    private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))) k),
  array['company', 'createdAt', 'messages', 'number', 'status', 'subject'],
  'only those fields leave the database');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(
    private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))->'messages'->0) k),
  array['attachments', 'authorName', 'authorType', 'body', 'createdAt'],
  '... and a message shows its author, text, time and files only');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))::text like '%pat@example.test%'),
  false, 'the address of the requester is not in it');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from again)))->>'number'),
  '1', 'the newer link of the same ticket opens it too');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'sam@example.test')))->>'company'),
  'Beta Desk', 'a link opens only its own ticket, in its own company');
select is(
  (select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'sam@example.test')))::text like '%Acme%'),
  false, '... and shows nothing from another company');
select is((select private.get_ticket_thread(tap.hash_of('A' || repeat('x', 42)))), null::jsonb,
  'an unknown token opens nothing');
select is((select private.get_ticket_thread(decode(repeat('00', 32), 'hex'))), null::jsonb,
  'a made-up hash opens nothing');
reset role;

update app.ticket_links set expires_at = now() - interval '1 second'
where token_hash = tap.hash_of((select link_token from handed where recipient = 'sam@example.test'));
set local role app_server;
select is((select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'sam@example.test')))),
  null::jsonb, 'an expired link opens nothing');
reset role;

update app.ticket_links set revoked_at = now()
where token_hash = tap.hash_of((select link_token from handed where recipient = 'pat@example.test'));
set local role app_server;
select is((select private.get_ticket_thread(tap.hash_of((select link_token from handed where recipient = 'pat@example.test')))),
  null::jsonb, 'a revoked link opens nothing');
select isnt((select private.get_ticket_thread(tap.hash_of((select link_token from again)))), null::jsonb,
  '... while the other link of that ticket still does');
reset role;

-- The throttle ------------------------------------------------------------------------
set local role app_server;
select private.submit_ticket('acme', 'Kim', 'kim@example.test', 'One', 'm');
select private.submit_ticket('beta', 'Kim', 'KIM@example.test', 'Two', 'm');
select private.submit_ticket('acme', 'Kim', 'kim@example.test', 'Three', 'm');
select is(tap.violates($$ select private.submit_ticket('acme', 'Kim', 'kim@example.test', 'Four', 'm') $$),
  'tickets_recipient_limit', 'a fourth confirmation to one address within an hour is refused');
select is((select count(*) from private.get_public_workspace('acme')), 1::bigint, 'the lookup still works');
reset role;
select is((select count(*) from app.tickets where requester_email = 'kim@example.test'), 3::bigint,
  '... and the refused request stored nothing');
select is((select next_ticket_number from app.organizations where slug = 'acme'), 4,
  '... and did not use up a number');
set local role app_server;
select lives_ok($$ select private.submit_ticket('acme', 'Lou', 'lou@example.test', 'Hi', 'm') $$,
  'another address is not affected');
reset role;
update app.outbound_emails set created_at = now() - interval '61 minutes' where recipient = 'kim@example.test';
set local role app_server;
select lives_ok($$ select private.submit_ticket('acme', 'Kim', 'kim@example.test', 'Later', 'm') $$,
  'the address is accepted again once the hour has passed');
reset role;

-- Deleting ---------------------------------------------------------------------------
delete from app.organizations where slug = 'beta';
select is((select count(*) from app.ticket_links l join app.tickets t on t.id = l.ticket_id
           where t.requester_email = 'sam@example.test'), 0::bigint,
  'deleting a company deletes the links of its tickets');
select is((select count(*) from app.outbound_emails where recipient = 'sam@example.test'), 0::bigint,
  '... and the mail about them');

select * from finish();
rollback;
