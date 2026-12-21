-- Files on tickets: the private bucket nobody but the server can reach, the
-- attachments staff read (their own company's, once attached, and nothing
-- else), nobody writing them directly, and the table constraints that hold a
-- row to its shape and give every object its path.
begin;
select plan(33);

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
  ('a9000000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'Alice', 'Noted', true),
  ('a9000000-0000-0000-0000-000000000003', 'a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Quinn', 'Hello', false),
  ('b9000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Zed', 'Hi', false);
insert into app.attachments (id, organization_id, ticket_id, message_id, file_name, mime_type, size_bytes) values
  ('a8000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000001', 'screenshot.png', 'image/png', 1000),
  ('a8000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000002', 'invoice.pdf', 'application/pdf', 2000),
  ('a8000000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'pending.jpg', 'image/jpeg', 3000),
  ('b8000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'b7000000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000001', 'beta.webp', 'image/webp', 4000);

-- The bucket -----------------------------------------------------------------
select is((select public from storage.buckets where id = 'ticket-files'), false, 'the bucket is not public');
select is((select file_size_limit from storage.buckets where id = 'ticket-files'), 4194304::bigint, 'uploads are limited to 4 MiB');
select is((select allowed_mime_types from storage.buckets where id = 'ticket-files'),
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'], 'only PNG, JPEG, WebP and PDF are accepted');
select is(
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and (coalesce(qual, '') like '%ticket-files%' or coalesce(with_check, '') like '%ticket-files%')),
  0::bigint, 'no Storage policy mentions the bucket, so no browser role can reach it');

insert into storage.objects (bucket_id, name) values
  ('ticket-files', 'a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/a8000000-0000-0000-0000-000000000001.png');
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is((select count(*) from storage.objects where bucket_id = 'ticket-files'), 0::bigint,
  'the owner of the company cannot list its files in Storage');
select is(tap.violates($$ insert into storage.objects (bucket_id, name) values ('ticket-files', 'x/y/z.png') $$), '42501',
  '... or put one there');
select tap.as_anon();
select is((select count(*) from storage.objects where bucket_id = 'ticket-files'), 0::bigint,
  'anon cannot list them either');
reset role;

-- Reading ---------------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select results_eq($$ select file_name from app.attachments order by file_name $$,
  $$ values ('invoice.pdf'), ('screenshot.png') $$,
  'the owner of Acme reads the files attached to Acme''s messages, private notes included');
select is((select count(*) from app.attachments where message_id is null), 0::bigint,
  '... but not a pending upload');
select is((select count(*) from app.attachments where id = 'a8000000-0000-0000-0000-000000000003'), 0::bigint,
  '... not even by id');
select is((select count(*) from app.attachments where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  '... and none of Beta''s');
select is((select count(*) from app.attachments where id = 'b8000000-0000-0000-0000-000000000001'), 0::bigint,
  '... not even by id');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.attachments), 2::bigint, 'an agent of Acme reads the same two');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select results_eq($$ select file_name from app.attachments $$, $$ values ('beta.webp') $$,
  'the owner of Beta reads Beta''s file only');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.attachments), 0::bigint, 'a user in no company reads nothing');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.attachments), 0::bigint, 'a member whose session was revoked reads nothing');
select tap.as_anon();
select throws_ok($$ select * from app.attachments $$, '42501', null, 'anon cannot read attachments');

-- Nobody writes them directly -------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'mine.png', 'image/png', 10) $$),
  '42501', 'even the owner cannot insert an attachment');
select is(tap.violates($$ update app.attachments set file_name = 'edited.png' $$), '42501', '... edit one');
select is(tap.violates($$ delete from app.attachments $$), '42501', '... or delete one');

-- Constraints (as the table owner, which RLS and grants do not restrict) -------
reset role;
select is(
  (select array_agg(object_path order by object_path) from app.attachments
   where id in ('a8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-000000000003', 'b8000000-0000-0000-0000-000000000001')),
  array[
    'a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/a8000000-0000-0000-0000-000000000001.png',
    'a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/a8000000-0000-0000-0000-000000000002.pdf',
    'a0a00000-0000-0000-0000-000000000001/a7000000-0000-0000-0000-000000000001/a8000000-0000-0000-0000-000000000003.jpg',
    'b0b00000-0000-0000-0000-000000000002/b7000000-0000-0000-0000-000000000001/b8000000-0000-0000-0000-000000000001.webp'],
  'every object path is company, ticket, id and the extension of its type');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a.svg', 'image/svg+xml', 10) $$),
  '23502', 'only the four types are stored (any other has no path, so it has no row)');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 0) $$),
  'attachments_size_bytes_check', 'an empty file is refused');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 4194305) $$),
  'attachments_size_bytes_check', '... and one over 4 MiB');
select lives_ok($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 4194304) $$,
  '... but exactly 4 MiB is fine');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', E'a.png\r\nX: y', 'image/png', 10) $$),
  'attachments_file_name_plain', 'a file name cannot hold a line break');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', ' a.png', 'image/png', 10) $$),
  'attachments_file_name_plain', '... or start with a space');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', repeat('n', 256), 'image/png', 10) $$),
  'attachments_file_name_plain', '... or be longer than 255 characters');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, file_name, mime_type, size_bytes)
  values ('b0b00000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000001', 'a.png', 'image/png', 10) $$),
  'attachments_ticket_id_organization_id_fk', 'a file cannot name another company''s ticket');
select is(tap.violates($$ insert into app.attachments (organization_id, ticket_id, message_id, file_name, mime_type, size_bytes)
  values ('a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000003', 'a.png', 'image/png', 10) $$),
  'attachments_message_id_ticket_id_fk', '... or be attached to a message of another ticket');
select is(tap.violates($$ update app.attachments set discarded_at = now() where id = 'a8000000-0000-0000-0000-000000000001' $$),
  'attachments_discarded_unattached', 'only a pending upload can be discarded');
delete from app.messages where id = 'a9000000-0000-0000-0000-000000000001';
select is((select count(*) from app.attachments where id = 'a8000000-0000-0000-0000-000000000001'), 0::bigint,
  'deleting a message deletes its files');
delete from app.organizations where id = 'b0b00000-0000-0000-0000-000000000002';
select is((select count(*) from app.attachments where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  'deleting a company deletes its files');

select * from finish();
rollback;
