-- Files on an agent's reply: reserving a row before the file is stored, giving up
-- on one, and attaching the agent's own pending files when the message is sent.
-- A file is its uploader's alone until then.
begin;
select plan(41);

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
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Acme one', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Acme two', 'Quinn', 'quinn@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta one', 'Zed', 'zed@example.test');

insert into app.messages (id, ticket_id, organization_id, author_type, author_name, body, is_internal) values
  ('a9000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', 'See attached', false),
  ('a9000000-0000-0000-0000-000000000003', 'a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Quinn', 'Hello', false),
  ('b9000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Zed', 'Hi', false);

-- Files go to the agents' own uploads first: reserving, discarding and attaching
-- while a message is sent. A file is the uploader's alone until it is attached.

-- Reserving ---------------------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
create temp table reserved on commit drop as
  select * from private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'shot.png', 'image/png', 1234);
grant select on reserved to public;
select is((select count(*) from reserved), 1::bigint, 'an agent reserves a row for a file on a ticket of their company');
select matches((select object_path from reserved),
  '^a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/[0-9a-f-]{36}\.png$',
  '... and gets the path to store it at: company, ticket, id and extension');
select is((select count(*) from app.attachments), 0::bigint, '... which is pending, so not even they can list it');
reset role;
select results_eq($$ select uploader_id, message_id, file_name, size_bytes from app.attachments $$,
  $$ values ('b0000000-0000-0000-0000-00000000000b'::uuid, null::uuid, 'shot.png', 1234) $$,
  'the row is the agent''s, has no message yet, and keeps the name and size they gave');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.reserve_attachment('b7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 10) $$,
  'P0002', null, 'a ticket of another company is as good as missing');
select throws_ok($$ select private.reserve_attachment('a7000000-0000-0000-0000-0000000000ff', 'a.png', 'image/png', 10) $$,
  'P0002', null, '... like one that does not exist');
select is(tap.violates($$ select private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'a.svg', 'image/svg+xml', 10) $$),
  '23502', 'a type that is not accepted has no row');
select is(tap.violates($$ select private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'big.png', 'image/png', 4194305) $$),
  'attachments_size_bytes_check', 'a file over 4 MiB has none either');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 10) $$,
  '42501', null, 'a user in no company cannot reserve');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 10) $$,
  '42501', null, 'neither can a member whose session was revoked');
select tap.as_anon();
select throws_ok($$ select private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 10) $$,
  '42501', null, 'nor anon');

-- At most three wait for a message; the oldest gives way -----------------------
-- Each upload is its own request in real life, so each has its own creation time.
reset role;
delete from app.attachments;
insert into app.attachments (organization_id, ticket_id, uploader_id, file_name, mime_type, size_bytes, created_at) values
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'one.png', 'image/png', 1, now() - interval '3 minutes'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'two.png', 'image/png', 1, now() - interval '2 minutes'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'three.png', 'image/png', 1, now() - interval '1 minute'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'alice.png', 'image/png', 1, now() - interval '4 minutes'),
  ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000b', 'other-ticket.png', 'image/png', 1, now() - interval '5 minutes');
select is((select count(*) from app.attachments where discarded_at is null and uploader_id = 'b0000000-0000-0000-0000-00000000000b' and ticket_id = 'a7000000-0000-0000-0000-000000000001'), 3::bigint,
  'three uploads can wait together');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.reserve_attachment('a7000000-0000-0000-0000-000000000001', 'four.png', 'image/png', 1) $$,
  'a fourth upload is accepted');
reset role;
select results_eq($$ select file_name from app.attachments where discarded_at is not null $$, $$ values ('one.png') $$,
  '... by discarding the oldest and nothing else');
select is((select count(*) from app.attachments where discarded_at is null and uploader_id = 'b0000000-0000-0000-0000-00000000000b' and ticket_id = 'a7000000-0000-0000-0000-000000000001'), 3::bigint,
  '... which leaves three of the agent''s own');
select is((select count(*) from app.attachments where discarded_at is null and file_name in ('alice.png', 'other-ticket.png')), 2::bigint,
  '... while a colleague''s upload and one on another ticket are not counted');

-- Discarding -------------------------------------------------------------------
delete from app.attachments;
insert into app.attachments (id, organization_id, ticket_id, message_id, uploader_id, file_name, mime_type, size_bytes) values
  ('a8000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'bobs.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'a0000000-0000-0000-0000-00000000000a', 'alices.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'sent.png', 'image/png', 1),
  ('b8000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'b7000000-0000-0000-0000-000000000001', null, 'c0000000-0000-0000-0000-00000000000c', 'beta.png', 'image/png', 1);
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.discard_attachment('a8000000-0000-0000-0000-000000000001') $$, 'an agent discards their own pending upload');
select lives_ok($$ select private.discard_attachment('a8000000-0000-0000-0000-000000000002') $$, '... and asking about a colleague''s is not an error');
select lives_ok($$ select private.discard_attachment('a8000000-0000-0000-0000-000000000003') $$, '... nor is one already sent');
select lives_ok($$ select private.discard_attachment('b8000000-0000-0000-0000-000000000001') $$, '... nor one of another company');
reset role;
select results_eq($$ select file_name from app.attachments where discarded_at is not null $$, $$ values ('bobs.png') $$,
  'only the agent''s own pending upload was discarded');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.discard_attachment('a8000000-0000-0000-0000-000000000002') $$, '42501', null,
  'a user in no company cannot discard');

-- Sending a message with files ---------------------------------------------------
reset role;
delete from app.attachments;
insert into app.attachments (id, organization_id, ticket_id, message_id, uploader_id, file_name, mime_type, size_bytes) values
  ('a8000000-0000-0000-0000-000000000011', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'bobs1.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000012', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'bobs2.pdf', 'application/pdf', 1),
  ('a8000000-0000-0000-0000-000000000013', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'bobs3.jpg', 'image/jpeg', 1),
  ('a8000000-0000-0000-0000-000000000014', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'bobs4.webp', 'image/webp', 1),
  ('a8000000-0000-0000-0000-000000000015', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'a0000000-0000-0000-0000-00000000000a', 'alices.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000016', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', null, 'b0000000-0000-0000-0000-00000000000b', 'other-ticket.png', 'image/png', 1),
  ('a8000000-0000-0000-0000-000000000017', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'gone.png', 'image/png', 1),
  ('b8000000-0000-0000-0000-000000000011', 'b0b00000-0000-0000-0000-000000000002', 'b7000000-0000-0000-0000-000000000001', null, 'c0000000-0000-0000-0000-00000000000c', 'beta.png', 'image/png', 1);
update app.attachments set discarded_at = now() where id = 'a8000000-0000-0000-0000-000000000017';

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Here you go', false, null,
  array['a8000000-0000-0000-0000-000000000011', 'a8000000-0000-0000-0000-000000000012']::uuid[]) $$,
  'an agent sends a reply with two of their own pending files');
select results_eq($$ select a.file_name from app.attachments a join app.messages m on m.id = a.message_id
    where m.body = 'Here you go' order by a.file_name $$,
  $$ values ('bobs1.png'), ('bobs2.pdf') $$, '... and both are attached to it');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'pending',
  '... and the reply still leaves the ticket waiting for the customer');
select is((select count(*) from app.attachments where message_id is null), 0::bigint,
  '... and the agent no longer has pending uploads to see: attached files are the company''s to read');

-- Refused: nothing is written ----------------------------------------------------
reset role;
update app.attachments set message_id = null where id in ('a8000000-0000-0000-0000-000000000011', 'a8000000-0000-0000-0000-000000000012');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Colleague file', false, null,
  array['a8000000-0000-0000-0000-000000000015']::uuid[]) $$), 'attachments_unavailable',
  'a colleague''s pending file cannot be attached');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Other ticket', false, null,
  array['a8000000-0000-0000-0000-000000000016']::uuid[]) $$), 'attachments_unavailable',
  '... nor one uploaded for another ticket');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Discarded', false, null,
  array['a8000000-0000-0000-0000-000000000017']::uuid[]) $$), 'attachments_unavailable',
  '... nor a discarded one');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Beta file', false, null,
  array['b8000000-0000-0000-0000-000000000011']::uuid[]) $$), 'attachments_unavailable',
  '... nor another company''s');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Nothing there', false, null,
  array['a8000000-0000-0000-0000-0000000000ff']::uuid[]) $$), 'attachments_unavailable',
  '... nor one that does not exist');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Too many', false, null,
  array['a8000000-0000-0000-0000-000000000011', 'a8000000-0000-0000-0000-000000000012',
        'a8000000-0000-0000-0000-000000000013', 'a8000000-0000-0000-0000-000000000014']::uuid[]) $$), 'messages_attachment_limit',
  'a message takes at most three files');
select is((select count(*) from app.messages where body in ('Colleague file', 'Other ticket', 'Discarded', 'Beta file', 'Nothing there', 'Too many')), 0::bigint,
  'none of the refused messages was written');
reset role;
select is((select count(*) from app.attachments where message_id is not null and ticket_id = 'a7000000-0000-0000-0000-000000000001'
  and uploader_id = 'b0000000-0000-0000-0000-00000000000b'), 0::bigint, 'and no file was attached by the refused ones');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Same file twice', false, null,
  array['a8000000-0000-0000-0000-000000000011', 'a8000000-0000-0000-0000-000000000011']::uuid[]) $$,
  'naming a file twice attaches it once');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Three files', true, null,
  array['a8000000-0000-0000-0000-000000000012', 'a8000000-0000-0000-0000-000000000013']::uuid[]) $$,
  'a private note can carry files too');
select is((select status from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), 'pending',
  '... without touching the status');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'No files', false, null, null) $$,
  'a message with no list of files is as before');
select lives_ok($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Old call', false) $$,
  '... and so is a call that names neither status nor files');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Again', false, null,
  array['a8000000-0000-0000-0000-000000000011']::uuid[]) $$), 'attachments_unavailable',
  'a file that is attached cannot be attached to a second message');
reset role;
select is((select count(*) from app.outbound_emails where kind = 'ticket_reply'), 4::bigint,
  'each reply queued its mail, the refused ones none');

select * from finish();
rollback;
