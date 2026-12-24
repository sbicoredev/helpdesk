-- Files from the customer's side: the ticket link is all a visitor supplies, so a
-- file is reserved, given up, attached and downloaded on that link's ticket and
-- nowhere else; a private note's files are never shown; an upload link, which
-- exists only to attach files to a new ticket's first message, reads and writes
-- nothing else; and a link that is unknown, expired or revoked does nothing.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(67);

create schema tap;
grant usage on schema tap to public;
grant usage on schema extensions to app_server;
create function tap.as_user(uid uuid, sid uuid, extra jsonb default '{}') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated') || extra)::text, true);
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
create function tap.link_for(ticket uuid, token text) returns void language sql as $$
  insert into app.ticket_links (ticket_id, token_hash) values (ticket, tap.hash_of(token))
$$;
grant execute on function tap.as_user(uuid, uuid, jsonb), tap.violates(text), tap.hash_of(text),
  tap.link_for(uuid, text) to public;

-- alice owns Acme and bob is its agent. carol owns Beta.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- Pat's ticket and Quinn's are Acme's; Rae's is Beta's. Pat's has the customer's
-- first message, an agent's public reply and a private note.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test');
insert into app.messages (id, ticket_id, organization_id, author_type, author_id, author_name, body, is_internal, created_at) values
  ('a9000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', null, 'Pat', 'It is smoking.', false, now() - interval '3 hours'),
  ('a9000000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Here is the invoice.', false, now() - interval '2 hours'),
  ('a9000000-0000-0000-0000-000000000003', 'a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'b0000000-0000-0000-0000-00000000000b', 'Bob', 'Do not tell Pat.', true, now() - interval '1 hour'),
  ('a9000000-0000-0000-0000-000000000004', 'a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', null, 'Quinn', 'Hello', false, now()),
  ('b9000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', null, 'Rae', 'Hi', false, now());
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-link');
select tap.link_for('a7000000-0000-0000-0000-000000000002', 'quinn-link');
select tap.link_for('b7000000-0000-0000-0000-000000000001', 'rae-link');
-- Links for every way of not working, and the upload link of Pat's first message.
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-expired');
select tap.link_for('a7000000-0000-0000-0000-000000000001', 'pat-revoked');
update app.ticket_links set expires_at = now() - interval '1 second' where token_hash = tap.hash_of('pat-expired');
update app.ticket_links set revoked_at = now() where token_hash = tap.hash_of('pat-revoked');
insert into app.ticket_links (ticket_id, token_hash, purpose, message_id, expires_at) values
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('pat-upload'), 'upload', 'a9000000-0000-0000-0000-000000000001', now() + interval '15 minutes'),
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('pat-upload-expired'), 'upload', 'a9000000-0000-0000-0000-000000000001', now() - interval '1 second'),
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('pat-upload-revoked'), 'upload', 'a9000000-0000-0000-0000-000000000001', now() + interval '15 minutes');
update app.ticket_links set revoked_at = now() where token_hash = tap.hash_of('pat-upload-revoked');

-- Files already on messages: the agent's reply to Pat has one, the private note
-- has another, and Quinn's and Rae's tickets have their own.
insert into app.attachments (id, organization_id, ticket_id, message_id, uploader_id, file_name, mime_type, size_bytes) values
  ('a8000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000b', 'invoice.pdf', 'application/pdf', 2048),
  ('a8000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-00000000000b', 'secret.png', 'image/png', 10),
  ('a8000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', 'a9000000-0000-0000-0000-000000000004', null, 'quinn.png', 'image/png', 10),
  ('b8000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'b7000000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000001', null, 'rae.png', 'image/png', 10);

-- Who may call what -------------------------------------------------------------------
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role']) r,
     unnest(array[
       'private.reserve_customer_attachment(bytea, text, text, integer)',
       'private.discard_customer_attachment(bytea, uuid)',
       'private.attach_first_message_files(bytea, uuid[])',
       'private.get_customer_attachment(bytea, uuid)']) f
   where has_function_privilege(r, f, 'execute')),
  0::bigint, 'only app_server can run the functions that handle a customer''s files');
select is(
  (select count(*) from unnest(array[
       'private.reserve_customer_attachment(bytea, text, text, integer)',
       'private.discard_customer_attachment(bytea, uuid)',
       'private.attach_first_message_files(bytea, uuid[])',
       'private.get_customer_attachment(bytea, uuid)']) f
   where has_function_privilege('app_server', f, 'execute')),
  4::bigint, '... and it can run all four');

-- The links ---------------------------------------------------------------------------
select is(tap.violates($$ insert into app.ticket_links (ticket_id, token_hash, purpose)
    values ('a7000000-0000-0000-0000-000000000001', tap.hash_of('x1'), 'upload') $$),
  'ticket_links_upload_message_check', 'an upload link must name the message it attaches to');
select is(tap.violates($$ insert into app.ticket_links (ticket_id, token_hash, message_id)
    values ('a7000000-0000-0000-0000-000000000001', tap.hash_of('x2'), 'a9000000-0000-0000-0000-000000000001') $$),
  'ticket_links_upload_message_check', 'a view link names none');
select is(tap.violates($$ insert into app.ticket_links (ticket_id, token_hash, purpose)
    values ('a7000000-0000-0000-0000-000000000001', tap.hash_of('x3'), 'admin') $$),
  'ticket_links_purpose_check', 'there are only the two purposes');
select is(tap.violates($$ insert into app.ticket_links (ticket_id, token_hash, purpose, message_id)
    values ('a7000000-0000-0000-0000-000000000002', tap.hash_of('x4'), 'upload', 'a9000000-0000-0000-0000-000000000001') $$),
  'ticket_links_message_id_ticket_id_fk', 'a link cannot name a message of another ticket');

-- What the thread shows -----------------------------------------------------------------
set local role app_server;
select results_eq(
  $$ select a->>'fileName', a->>'mimeType', (a->>'sizeBytes')::integer
     from jsonb_array_elements(private.get_ticket_thread(tap.hash_of('pat-link'))->'messages') m,
          jsonb_array_elements(m->'attachments') a $$,
  $$ values ('invoice.pdf', 'application/pdf', 2048) $$,
  'the thread lists the files of the public messages, with name, type and size');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(
    private.get_ticket_thread(tap.hash_of('pat-link'))->'messages'->1->'attachments'->0) k),
  array['fileName', 'id', 'mimeType', 'sizeBytes'],
  '... and nothing else about them: no path, no uploader, no company');
select is(
  (select count(*) from jsonb_array_elements(private.get_ticket_thread(tap.hash_of('pat-link'))->'messages') m,
     jsonb_array_elements(m->'attachments') a where a->>'fileName' = 'secret.png'),
  0::bigint, 'a private note''s file is not in it');
select is(
  (select count(*) from jsonb_array_elements(private.get_ticket_thread(tap.hash_of('quinn-link'))->'messages') m,
     jsonb_array_elements(m->'attachments') a where a->>'fileName' <> 'quinn.png'),
  0::bigint, 'another ticket''s thread shows only that ticket''s files');
select is(private.get_ticket_thread(tap.hash_of('pat-upload')), null,
  'an upload link reads no thread');

-- An upload link is not a view link ---------------------------------------------------------
select throws_ok($$ select private.post_customer_reply(tap.hash_of('pat-upload'), 'sneaky') $$,
  'P0002', null, 'an upload link cannot reply');
select is(private.get_unusable_link(tap.hash_of('pat-upload-expired')), null,
  'an upload link that has run out is not offered a new link');
select is(private.get_unusable_link(tap.hash_of('pat-expired')), 'Acme Support',
  '... unlike a view link that has');
select throws_ok($$ select private.renew_ticket_link(tap.hash_of('pat-upload-revoked')) $$,
  'P0002', null, 'and no mail is queued for an upload link that was revoked');
reset role;
select is((select count(*) from app.outbound_emails where kind = 'link_renewal'), 0::bigint, '... none was');

-- Reserving ---------------------------------------------------------------------------------
set local role app_server;
create temp table reserved on commit drop as
  select * from private.reserve_customer_attachment(tap.hash_of('pat-link'), 'new.png', 'image/png', 1234);
grant select on reserved to public;
select is((select count(*) from reserved), 1::bigint, 'the holder of a view link reserves a row');
select matches((select object_path from reserved),
  '^a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/[0-9a-f-]{36}\.png$',
  '... and gets the path to store it at: the link''s company and ticket, the id and extension');
select lives_ok($$ select private.reserve_customer_attachment(tap.hash_of('pat-upload'), 'up.png', 'image/png', 1) $$,
  'an upload link may reserve too');
reset role;
select results_eq($$ select uploader_id, message_id, discarded_at, file_name, size_bytes from app.attachments
    where file_name in ('new.png', 'up.png') order by file_name $$,
  $$ values (null::uuid, null::uuid, null::timestamptz, 'new.png', 1234), (null::uuid, null::uuid, null::timestamptz, 'up.png', 1) $$,
  'the rows have no uploader and no message yet, and keep the name and size given');

set local role app_server;
select throws_ok($$ select private.reserve_customer_attachment(tap.hash_of('nobody'), 'a.png', 'image/png', 1) $$,
  'P0002', null, 'a link nobody made reserves nothing');
select throws_ok($$ select private.reserve_customer_attachment(tap.hash_of('pat-expired'), 'a.png', 'image/png', 1) $$,
  'P0002', null, '... nor does one that has run out');
select throws_ok($$ select private.reserve_customer_attachment(tap.hash_of('pat-revoked'), 'a.png', 'image/png', 1) $$,
  'P0002', null, '... nor one that was revoked');
select throws_ok($$ select private.reserve_customer_attachment(tap.hash_of('pat-upload-expired'), 'a.png', 'image/png', 1) $$,
  'P0002', null, '... nor an upload link that has run out');
select is(tap.violates($$ select private.reserve_customer_attachment(tap.hash_of('pat-link'), 'a.svg', 'image/svg+xml', 1) $$),
  '23502', 'a type that is not accepted has no row');
select is(tap.violates($$ select private.reserve_customer_attachment(tap.hash_of('pat-link'), 'big.png', 'image/png', 4194305) $$),
  'attachments_size_bytes_check', 'a file over 4 MiB has none either');
select lives_ok($$ select private.reserve_customer_attachment(tap.hash_of('rae-link'), 'rae2.png', 'image/png', 1) $$,
  'a link of the other company reserves on its own ticket');
reset role;
select results_eq($$ select ticket_id from app.attachments where file_name = 'rae2.png' $$,
  $$ values ('b7000000-0000-0000-0000-000000000001'::uuid) $$, '... and that is where the row is');

-- At most three wait; the oldest gives way ----------------------------------------------------
delete from app.attachments where message_id is null;
insert into app.attachments (organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes, created_at) values
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'c1.png', 'image/png', 1, now() - interval '3 minutes'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'c2.png', 'image/png', 1, now() - interval '2 minutes'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'c3.png', 'image/png', 1, now() - interval '1 minute'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'bobs.png', 'image/png', 1, now() - interval '4 minutes'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', null, 'quinns.png', 'image/png', 1, now() - interval '5 minutes');
set local role app_server;
select lives_ok($$ select private.reserve_customer_attachment(tap.hash_of('pat-link'), 'c4.png', 'image/png', 1) $$,
  'a fourth upload is accepted');
reset role;
select results_eq($$ select file_name from app.attachments where discarded_at is not null $$, $$ values ('c1.png') $$,
  'the oldest of the customer''s pending files was given up, and no agent''s or other ticket''s');
select is((select count(*) from app.attachments where ticket_id = 'a7000000-0000-0000-0000-000000000001'
    and uploader_id is null and message_id is null and discarded_at is null), 3::bigint,
  '... leaving three waiting');

-- Giving up -----------------------------------------------------------------------------------
delete from app.attachments where message_id is null;
insert into app.attachments (id, organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes) values
  ('a8000000-0000-0000-0000-000000000011', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'mine.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000012', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'bobs.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000013', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', null, 'quinns.png', 'image/png', 1);
set local role app_server;
select lives_ok($$ select private.discard_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000012') $$,
  'asking to give up an agent''s pending file is not an error');
select lives_ok($$ select private.discard_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000013') $$,
  '... nor one of another ticket');
select lives_ok($$ select private.discard_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000001') $$,
  '... nor one already on a message');
reset role;
select is((select count(*) from app.attachments where discarded_at is not null), 0::bigint, 'none of them was touched');
set local role app_server;
select lives_ok($$ select private.discard_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000011') $$,
  'the ticket''s own pending file is given up');
select throws_ok($$ select private.discard_customer_attachment(tap.hash_of('pat-expired'), 'a8000000-0000-0000-0000-000000000011') $$,
  'P0002', null, 'a link that has run out gives up nothing');
reset role;
select results_eq($$ select file_name from app.attachments where discarded_at is not null $$, $$ values ('mine.png') $$,
  'only the one file was marked');

-- Attaching the files of a new ticket -------------------------------------------------------------
delete from app.attachments where message_id is null;
insert into app.attachments (id, organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes, discarded_at) values
  ('a8000000-0000-0000-0000-000000000021', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'one.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000022', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'two.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000023', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'three.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000024', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'gone.png', 'image/png', 1, now()),
  ('a8000000-0000-0000-0000-000000000025', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'bobs.png', 'image/png', 1, null),
  ('a8000000-0000-0000-0000-000000000026', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', null, 'quinns.png', 'image/png', 1, null);
set local role app_server;
select throws_ok($$ select private.attach_first_message_files(tap.hash_of('pat-link'),
    array['a8000000-0000-0000-0000-000000000021']::uuid[]) $$,
  'P0002', null, 'a view link cannot attach files to the first message');
select throws_ok($$ select private.attach_first_message_files(tap.hash_of('pat-upload-expired'),
    array['a8000000-0000-0000-0000-000000000021']::uuid[]) $$,
  'P0002', null, 'an upload link that has run out cannot');
select throws_ok($$ select private.attach_first_message_files(tap.hash_of('pat-upload-revoked'),
    array['a8000000-0000-0000-0000-000000000021']::uuid[]) $$,
  'P0002', null, '... nor one that was revoked');
select throws_ok($$ select private.attach_first_message_files(tap.hash_of('nobody'),
    array['a8000000-0000-0000-0000-000000000021']::uuid[]) $$,
  'P0002', null, '... nor one nobody made');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-000000000026']::uuid[]) $$),
  'attachments_unavailable', 'a file of another ticket is not available');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-000000000025']::uuid[]) $$),
  'attachments_unavailable', '... nor an agent''s pending file');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-000000000024']::uuid[]) $$),
  'attachments_unavailable', '... nor one that was given up');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-0000000000ff']::uuid[]) $$),
  'attachments_unavailable', '... nor one that does not exist');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-000000000022',
          'a8000000-0000-0000-0000-000000000023', 'a8000000-0000-0000-0000-000000000026']::uuid[]) $$),
  'messages_attachment_limit', 'more than three is refused');
reset role;
select is((select count(*) from app.attachments where message_id is null and discarded_at is null), 5::bigint,
  'every refused call left all the files pending');

set local role app_server;
select lives_ok($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-000000000022',
          'a8000000-0000-0000-0000-000000000021']::uuid[]) $$,
  'two files, one named twice, go onto the first message');
select lives_ok($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000021', 'a8000000-0000-0000-0000-000000000022']::uuid[]) $$,
  '... and asking again for the same files is not an error');
reset role;
select results_eq($$ select file_name from app.attachments where message_id = 'a9000000-0000-0000-0000-000000000001' order by file_name $$,
  $$ values ('one.png'), ('two.png') $$, 'they are on the message the link is bound to');
set local role app_server;
select lives_ok($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000023']::uuid[]) $$,
  'a third file may follow');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000026']::uuid[]) $$),
  'attachments_unavailable', 'a file that is not this ticket''s is still refused');
reset role;
insert into app.attachments (id, organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes) values
  ('a8000000-0000-0000-0000-000000000027', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'four.png', 'image/png', 1);
set local role app_server;
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('pat-upload'),
    array['a8000000-0000-0000-0000-000000000027']::uuid[]) $$),
  'messages_attachment_limit', 'a fourth file on a message is refused');
reset role;
select is((select message_id from app.attachments where id = 'a8000000-0000-0000-0000-000000000027'), null,
  '... and stays pending');

-- Downloading ---------------------------------------------------------------------------------------
set local role app_server;
select results_eq(
  $$ select object_path, file_name, mime_type from private.get_customer_attachment(
       tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000001') $$,
  $$ values ('a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/a8000000-0000-0000-0000-000000000001.pdf',
             'invoice.pdf', 'application/pdf') $$,
  'a link finds a file on a public message of its own ticket');
select results_eq(
  $$ select file_name from private.get_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000021') $$,
  $$ values ('one.png') $$, '... including one the customer attached to their own first message');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000002') $$,
  'a private note''s file is never found');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000003') $$,
  'nor one on another ticket of the same company');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-link'), 'b8000000-0000-0000-0000-000000000001') $$,
  'nor one of another company');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-link'), 'a8000000-0000-0000-0000-000000000027') $$,
  'nor one that is still pending');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-upload'), 'a8000000-0000-0000-0000-000000000001') $$,
  'an upload link downloads nothing');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-expired'), 'a8000000-0000-0000-0000-000000000001') $$,
  'a link that has run out downloads nothing');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('pat-revoked'), 'a8000000-0000-0000-0000-000000000001') $$,
  '... nor one that was revoked');
select is_empty($$ select * from private.get_customer_attachment(tap.hash_of('nobody'), 'a8000000-0000-0000-0000-000000000001') $$,
  '... nor one nobody made');
reset role;

-- Staff see what a customer attached, in their own company only -------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.attachments where file_name in ('one.png', 'two.png', 'three.png')), 3::bigint,
  'the company''s staff see the files a customer attached');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.attachments where file_name in ('one.png', 'two.png', 'three.png')), 0::bigint,
  'another company''s staff see none of them');
reset role;

select * from finish();
rollback;
