-- Where a customer's message is written with files: filing a ticket can hand back
-- an upload link bound to the first message, and a reply names the files it
-- carries. The old calls without files still work, a refused call changes
-- nothing, and the upload link, which exists only to attach files, does nothing
-- else.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(40);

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
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test', now(), '{"name":"Bob"}');
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme');
insert into app.memberships (user_id, organization_id, role) values
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'owner');

-- Pat's ticket is waiting for her; Quinn has one too.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, status) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 100, 'Printer on fire', 'Pat', 'pat@example.test', 'pending'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 101, 'Invoice question', 'Quinn', 'quinn@example.test', 'open');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
select t.id, t.organization_id, 'customer', t.requester_name, 'First message.' from app.tickets t;
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-link');
select tap.link_for('a7000000-0000-0000-0000-000000000002', 'quinn-link');

-- Who may call what and the old signatures ------------------------------------------------
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role', 'app_server']) r
   where has_function_privilege(r, 'private.issue_upload_link(uuid, uuid)', 'execute')),
  0::bigint, 'nobody can make an upload link directly, not even app_server');
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role']) r,
     unnest(array['private.submit_ticket(text, text, text, text, text, boolean)',
                  'private.post_customer_reply(bytea, text, uuid[])']) f
   where has_function_privilege(r, f, 'execute')),
  0::bigint, 'only app_server can file a ticket or reply as a customer');
select ok(has_function_privilege('app_server', 'private.submit_ticket(text, text, text, text, text, boolean)', 'execute')
    and has_function_privilege('app_server', 'private.post_customer_reply(bytea, text, uuid[])', 'execute'),
  '... and it can');
select is(to_regprocedure('private.submit_ticket(text, text, text, text, text)'), null,
  'the earlier signatures are gone, so nothing runs without the new rules');
select is(to_regprocedure('private.post_customer_reply(bytea, text)'), null, '... both of them');

-- Filing a ticket -------------------------------------------------------------------------------
set local role app_server;
select is((select private.submit_ticket('acme', 'Ann', 'ann@example.test', 'No files', 'Plain request')), null::text,
  'filing a ticket without files answers null');
create temp table filed on commit drop as
  select private.submit_ticket('acme', 'Ben', 'ben@example.test', 'With files', 'See the pictures', true) as token;
grant select on filed to public;
reset role;
select is((select count(*) from app.ticket_links where purpose = 'upload' and ticket_id in
    (select id from app.tickets where requester_email = 'ann@example.test')), 0::bigint,
  '... and makes no upload link');
select matches((select token from filed), '^[A-Za-z0-9_-]{43}$',
  'asking for an upload link returns a token in the shape every link has');
select results_eq(
  $$ select l.purpose, m.body, l.expires_at = now() + interval '15 minutes', l.revoked_at is null
     from app.ticket_links l join app.messages m on m.id = l.message_id
     where l.ticket_id in (select id from app.tickets where requester_email = 'ben@example.test') $$,
  $$ values ('upload', 'See the pictures', true, true) $$,
  '... for the new ticket''s first message, lasting 15 minutes');
select is((select count(*) from app.ticket_links where token_hash = sha256(convert_to((select token from filed), 'UTF8'))), 1::bigint,
  'the database keeps only the token''s hash');
select is((select count(*) from app.ticket_links where ticket_id in
    (select id from app.tickets where requester_email = 'ben@example.test')), 1::bigint,
  'and the ticket has no other link: the mail makes its view link later');

set local role app_server;
select is(private.get_ticket_thread(tap.hash_of((select token from filed))), null,
  'the upload link reads no thread');
select throws_ok($$ select private.post_customer_reply(tap.hash_of((select token from filed)), 'sneaky') $$,
  'P0002', null, '... and cannot reply');
create temp table first_file on commit drop as
  select * from private.reserve_customer_attachment(tap.hash_of((select token from filed)), 'one.png', 'image/png', 5);
grant select on first_file to public;
select lives_ok($$ select private.attach_first_message_files(tap.hash_of((select token from filed)),
    array[(select id from first_file)]) $$,
  'it reserves a file and puts it on the first message');
reset role;
select results_eq($$ select a.file_name, m.body from app.attachments a join app.messages m on m.id = a.message_id
    where a.id = (select id from first_file) $$,
  $$ values ('one.png', 'See the pictures') $$, '... which is the message it was filed with');

-- A refused submission leaves no link behind ---------------------------------------------------------
set local role app_server;
select lives_ok($$ select private.submit_ticket('acme', 'Rae', 'rae@example.test', 'One', 'm', true) $$, 'a first request');
select lives_ok($$ select private.submit_ticket('acme', 'Rae', 'rae@example.test', 'Two', 'm', true) $$, 'a second');
select lives_ok($$ select private.submit_ticket('acme', 'Rae', 'rae@example.test', 'Three', 'm', true) $$, 'a third');
select is(tap.violates($$ select private.submit_ticket('acme', 'Rae', 'rae@example.test', 'Four', 'm', true) $$),
  'tickets_recipient_limit', 'a fourth in an hour is refused');
select is(tap.violates($$ select private.submit_ticket('nowhere', 'Rae', 'new@example.test', 'Five', 'm', true) $$),
  'P0002', 'so is one for a company that does not exist');
reset role;
select is((select count(*) from app.ticket_links where purpose = 'upload'), 4::bigint,
  'only the four accepted tickets with files have an upload link');

-- Replying with files -----------------------------------------------------------------------------------
delete from app.attachments;
insert into app.attachments (id, organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes, discarded_at) values
  ('a8000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'one.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'two.pdf', 'application/pdf', 1, null),
  ('a8000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'three.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000004', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'gone.png', 'image/png', 1, now()),
  ('a8000000-0000-0000-0000-000000000005', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'bobs.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000006', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', null, 'quinns.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000007', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'four.png', 'image/png', 1, null);
create temp table before_count on commit drop as
  select count(*) as n from app.messages where ticket_id = 'a7000000-0000-0000-0000-000000000001';
grant select on before_count to public;

set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Reply',
    array['a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000006']::uuid[]) $$),
  'attachments_unavailable', 'a file of another ticket is not available');
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Reply',
    array['a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000005']::uuid[]) $$),
  'attachments_unavailable', '... nor an agent''s pending file');
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Reply',
    array['a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000004']::uuid[]) $$),
  'attachments_unavailable', '... nor one that was given up');
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Reply',
    array['a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000ff']::uuid[]) $$),
  'attachments_unavailable', '... nor one that does not exist');
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Reply',
    array['a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000002',
          'a8000000-0000-0000-0000-000000000003', 'a8000000-0000-0000-0000-000000000007']::uuid[]) $$),
  'messages_attachment_limit', 'four files are too many');
select throws_ok($$ select private.post_customer_reply(tap.hash_of('nobody'), 'Reply',
    array['a8000000-0000-0000-0000-000000000001']::uuid[]) $$,
  'P0002', null, 'a link nobody made cannot reply with files');
reset role;
select is((select count(*) from app.messages where ticket_id = 'a7000000-0000-0000-0000-000000000001'),
  (select n from before_count), 'no refused reply wrote a message');
select is((select count(*) from app.attachments where message_id is not null), 0::bigint, '... or attached a file');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'pending',
  '... or reopened the ticket');

set local role app_server;
select lives_ok($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Here are two.',
    array['a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000002',
          'a8000000-0000-0000-0000-000000000001']::uuid[]) $$,
  'a reply with two files, one named twice, is accepted');
reset role;
select results_eq($$ select a.file_name from app.attachments a join app.messages m on m.id = a.message_id
    where m.body = 'Here are two.' order by a.file_name $$,
  $$ values ('one.png'), ('two.pdf') $$, 'the files are on that message');
select results_eq($$ select author_type, author_id, is_internal from app.messages where body = 'Here are two.' $$,
  $$ values ('customer', null::uuid, false) $$, '... which is the customer''s, public and written by nobody');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'open',
  'the ticket is open again');
set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'Again',
    array['a8000000-0000-0000-0000-000000000001']::uuid[]) $$),
  'attachments_unavailable', 'a file that is already on a message cannot be sent again');
select lives_ok($$ select private.post_customer_reply(tap.hash_of('pat-link'), 'No files here.') $$,
  'a reply without files still works as before');
select results_eq(
  $$ select m->>'body', jsonb_array_length(m->'attachments')
     from jsonb_array_elements(private.get_ticket_thread(tap.hash_of('pat-link'))->'messages') m
     where m->>'body' in ('Here are two.', 'No files here.') order by m->>'body' $$,
  $$ values ('Here are two.', 2), ('No files here.', 0) $$,
  'the thread shows each reply with its own files');
select results_eq(
  $$ select a->>'fileName'
     from jsonb_array_elements(private.get_ticket_thread(tap.hash_of('quinn-link'))->'messages') m,
          jsonb_array_elements(m->'attachments') a $$,
  $$ select 'none'::text where false $$, 'another ticket''s thread shows none of them');
select results_eq(
  $$ select file_name from private.get_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000002') $$,
  $$ values ('two.pdf') $$, 'the sender can download a file they attached');
select is_empty(
  $$ select * from private.get_customer_attachment(tap.hash_of('quinn-link'), 'a8000000-0000-0000-0000-000000000002') $$,
  '... and no one else''s link finds it');
reset role;

select * from finish();
rollback;
