-- Removing files nobody will see: which pending uploads the cleanup may take,
-- that nothing can attach one it has taken, that only rows without a message are
-- ever deleted, and that deleting a company names every file it had.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(26);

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
create function tap.as_user(uid uuid, sid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- The files of these tests differ by the last digit of their id only.
create function tap.file(n integer) returns uuid language sql as $$
  select ('a8000000-0000-0000-0000-00000000000' || n)::uuid
$$;
grant execute on function tap.violates(text), tap.hash_of(text), tap.as_user(uuid, uuid), tap.file(integer) to public;

-- alice owns Acme and bob is its agent. carol owns Beta.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 100, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 100, 'Other company', 'Zed', 'zed@example.test');
insert into app.messages (id, ticket_id, organization_id, author_type, author_name, body) values
  ('a9000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Pat', 'First message.'),
  ('b9000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Zed', 'Hi.');
insert into app.ticket_links (ticket_id, token_hash, purpose, message_id) values
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('view'), 'view', null),
  ('a7000000-0000-0000-0000-000000000001', tap.hash_of('upload'), 'upload', 'a9000000-0000-0000-0000-000000000001');

-- 1 attached long ago; 2 pending for over a day; 3 pending for under a day;
-- 4 given up a while ago; 5 given up just now; 6 an agent's, over a day old;
-- 7 Beta's, attached.
insert into app.attachments (id, organization_id, ticket_id, message_id, uploader_id, file_name, mime_type, size_bytes, created_at, discarded_at) values
  (tap.file(1), 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000001', null, 'sent.png', 'image/png', 1, now() - interval '40 days', null),
  (tap.file(2), 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, null, 'stale.png', 'image/png', 1, now() - interval '25 hours', null),
  (tap.file(3), 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, null, 'waiting.png', 'image/png', 1, now() - interval '23 hours', null),
  (tap.file(4), 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, null, 'given-up.png', 'image/png', 1, now() - interval '11 minutes', now() - interval '11 minutes'),
  (tap.file(5), 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, null, 'just-now.png', 'image/png', 1, now() - interval '1 minute', now()),
  (tap.file(6), 'a0a00000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', null, 'b0000000-0000-0000-0000-00000000000b', 'bobs.pdf', 'application/pdf', 1, now() - interval '2 days', null),
  (tap.file(7), 'b0b00000-0000-0000-0000-000000000002', 'b7000000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000001', null, 'beta.png', 'image/png', 1, now() - interval '40 days', null);

-- Who may call what ------------------------------------------------------------
select is(
  (select count(*) from unnest(array['authenticated', 'anon', 'service_role']) r,
     unnest(array['private.claim_unused_attachments(integer)', 'private.delete_attachments(uuid[])']) f
   where has_function_privilege(r, f, 'execute')),
  0::bigint, 'only app_server can run the cleanup');
select ok(has_function_privilege('app_server', 'private.claim_unused_attachments(integer)', 'execute')
    and has_function_privilege('app_server', 'private.delete_attachments(uuid[])', 'execute'),
  '... and it can');
select is(
  (select count(*) from unnest(array['anon', 'service_role', 'app_server']) r
   where has_function_privilege(r, 'private.delete_workspace()', 'execute')),
  0::bigint, 'only a signed-in user can ask to delete a company');

-- Claiming ---------------------------------------------------------------------
set local role app_server;
select is((select count(*) from private.claim_unused_attachments(0)), 0::bigint, 'a limit of nothing claims nothing');
create temp table first_claim on commit drop as select * from private.claim_unused_attachments(1);
grant select on first_claim to public;
select results_eq($$ select id from first_claim $$, $$ select tap.file(6) $$, 'the limit holds, the oldest first');
create temp table claimed on commit drop as select * from private.claim_unused_attachments(100);
grant select on claimed to public;
select results_eq($$ select id from claimed order by id $$,
  $$ values (tap.file(2)), (tap.file(4)), (tap.file(6)) $$,
  'stale and given-up uploads are claimed, and claimed again until their rows are gone');
reset role;
select results_eq($$ select c.object_path from claimed c order by c.id $$,
  $$ select a.object_path from app.attachments a where a.id in (tap.file(2), tap.file(4), tap.file(6)) order by a.id $$,
  'each with the path of its object');
select is((select count(*) from app.attachments where id in (tap.file(2), tap.file(4), tap.file(6)) and discarded_at is not null),
  3::bigint, 'a claimed row is marked discarded');
select is((select discarded_at from app.attachments where id = tap.file(4)), now() - interval '11 minutes',
  '... keeping the time it was given up');
select is((select count(*) from app.attachments where id in (tap.file(1), tap.file(3), tap.file(7)) and discarded_at is null),
  3::bigint, 'attached files and uploads under a day old are left alone');

-- A claimed file cannot be attached ----------------------------------------------
set local role app_server;
select is(tap.violates($$ select private.post_customer_reply(tap.hash_of('view'), 'Late', array[tap.file(2)]) $$),
  'attachments_unavailable', 'not by a customer''s reply');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('upload'), array[tap.file(2)]) $$),
  'attachments_unavailable', 'nor to a new ticket');
select is(tap.violates($$ select private.attach_first_message_files(tap.hash_of('upload'), array[tap.file(3), tap.file(2)]) $$),
  'attachments_unavailable', '... even beside one that is still good');
reset role;
select is((select message_id from app.attachments where id = tap.file(3)), null::uuid, '... which stays pending');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.post_message('a7000000-0000-0000-0000-000000000001', 'Late', false, null, array[tap.file(6)]) $$),
  'attachments_unavailable', 'nor by the agent who uploaded it');
reset role;

-- Forgetting -------------------------------------------------------------------
set local role app_server;
select is(private.delete_attachments(array[tap.file(1), tap.file(3), tap.file(7)]), 0,
  'a file on a message or still waiting is never deleted');
select is(private.delete_attachments(array[tap.file(2), tap.file(4), tap.file(6)]), 3, 'the claimed rows are deleted');
select is(private.delete_attachments(array[tap.file(2), tap.file(4), tap.file(6)]), 0, 'deleting them again does nothing');
select lives_ok($$ select private.attach_first_message_files(tap.hash_of('upload'), array[tap.file(3)]) $$,
  'a file that was not claimed still attaches');
select lives_ok($$ select private.attach_first_message_files(tap.hash_of('upload'), array[tap.file(3)]) $$,
  '... and asking again is not an error');
reset role;
select results_eq($$ select id from app.attachments order by id $$,
  $$ values (tap.file(1)), (tap.file(3)), (tap.file(5)), (tap.file(7)) $$, 'what is left');

-- Deleting a company names its files -------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.delete_workspace() $$, '42501', 'owner only', 'an agent gets no paths and deletes nothing');
reset role;
select is((select count(*) from app.attachments), 4::bigint, '... every row is still there');
create temp table expected on commit drop as
  select object_path from app.attachments where organization_id = 'a0a00000-0000-0000-0000-000000000001';
grant select on expected to public;
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.attachments where message_id is null), 0::bigint,
  'the owner cannot read pending uploads');
create temp table removed on commit drop as select unnest(private.delete_workspace()) as object_path;
reset role;
select results_eq($$ select object_path from removed order by 1 $$, $$ select object_path from expected order by 1 $$,
  'yet deleting the company names every file it had, the pending one included, and no other company''s');
select results_eq($$ select id from app.attachments $$, $$ select tap.file(7) $$, 'only the other company''s row remains');

select * from finish();
rollback;
