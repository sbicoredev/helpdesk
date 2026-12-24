-- Who has a ticket open: members record only themselves, see only their own
-- company's viewers, and cannot name a ticket of another company; a dead
-- session sees and writes nothing; the scheduled job forgets rows nobody
-- refreshed; rows go with their ticket's company and with their member.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(39);

-- pgTAP lives here, and some assertions run as app_server.
grant usage on schema extensions to app_server;

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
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
-- How many rows a statement changed.
create function tap.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function tap.as_user(uuid, uuid), tap.as_anon(), tap.violates(text), tap.rows_changed(text) to public;

-- alice owns Acme; bob and erin are its agents; fay is an Acme agent whose
-- session was revoked (no session row). carol owns Beta. dave is in no company.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.test',  now(), '{"name":"Erin"}'),
  ('f0000000-0000-0000-0000-00000000000f', 'fay@example.test',   now(), '{"name":"Fay"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.test',  now(), '{"name":"Dave"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now()),
  ('e1000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now()),
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', now());

insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('e0000000-0000-0000-0000-00000000000e', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('f0000000-0000-0000-0000-00000000000f', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test');

-- Writing your own row -----------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id, last_seen_at)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now() + interval '1 day') $$),
  1::bigint, 'a member records that they have a ticket of their company open');
select is((select is_replying from app.ticket_viewers where user_id = 'b0000000-0000-0000-0000-00000000000b'),
  false, '... not yet replying');
select is((select last_seen_at from app.ticket_viewers where user_id = 'b0000000-0000-0000-0000-00000000000b'), now(),
  '... stamped with the server''s clock, whatever time they offered');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a') $$),
  '42501', 'a member cannot record someone else as viewing');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000b') $$),
  '42501', 'a member cannot record themselves in another company');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('b7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b') $$),
  'ticket_viewers_ticket_id_organization_id_fk', 'nor name another company''s ticket under their own company');
select is((select count(*) from app.ticket_viewers), 1::bigint, '... and none of those left a row behind');

-- The member's own tab asks again every few seconds: the same upsert the app runs.
select is(tap.rows_changed($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id, is_replying)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', true)
  on conflict (ticket_id, user_id) do update set is_replying = excluded.is_replying $$),
  1::bigint, 'recording again updates the row');
select is((select count(*) from app.ticket_viewers where user_id = 'b0000000-0000-0000-0000-00000000000b'), 1::bigint,
  '... without adding another');
select is((select is_replying from app.ticket_viewers where user_id = 'b0000000-0000-0000-0000-00000000000b'), true,
  '... and says that the member is now replying');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id, is_replying)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', true)
  on conflict (ticket_id, user_id) do update set is_replying = excluded.is_replying $$),
  '42501', 'an upsert cannot reach another member''s row either');
select is(tap.violates($$ update app.ticket_viewers set user_id = 'a0000000-0000-0000-0000-00000000000a' $$),
  '42501', 'a row cannot be handed to someone else');
select is(tap.violates($$ update app.ticket_viewers set ticket_id = 'a7000000-0000-0000-0000-000000000002' $$),
  '42501', 'nor moved to another ticket');
select is(tap.violates($$ update app.ticket_viewers set last_seen_at = now() + interval '1 day' $$),
  '42501', 'nor have its time set by the member');
select is(tap.violates($$ delete from app.ticket_viewers $$), '42501', 'a member cannot delete rows; the job does');
reset role;

-- Reading the company's rows ---------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select results_eq(
  $$ select user_id, is_replying from app.ticket_viewers where ticket_id = 'a7000000-0000-0000-0000-000000000001' $$,
  $$ values ('b0000000-0000-0000-0000-00000000000b'::uuid, true) $$,
  'a colleague sees who has the ticket open, and that they are replying');
select is(tap.rows_changed($$ update app.ticket_viewers set is_replying = false $$), 0::bigint,
  'a colleague cannot change another member''s row');
reset role;

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is_empty($$ select 1 from app.ticket_viewers $$, 'another company sees none of it');
select is(tap.rows_changed($$ update app.ticket_viewers set is_replying = false $$), 0::bigint,
  '... and cannot change any of it');
reset role;

-- A session that is no longer active ---------------------------------------------------
select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is_empty($$ select 1 from app.ticket_viewers $$, 'a revoked session sees nothing');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f') $$),
  '42501', '... and records nothing');
reset role;

select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is_empty($$ select 1 from app.ticket_viewers $$, 'someone who belongs to no company sees nothing');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d') $$),
  '42501', '... and cannot record themselves in a company they are not in');
reset role;

select tap.as_anon();
select is(tap.violates($$ select * from app.ticket_viewers $$), '42501', 'anon cannot read viewers');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b') $$),
  '42501', '... or write them');
reset role;

-- Forgetting ----------------------------------------------------------------------------
select is(
  (select count(*) from unnest(array['anon', 'authenticated', 'service_role']) r
   where has_function_privilege(r, 'private.delete_stale_ticket_viewers()', 'execute')),
  0::bigint, 'only app_server can run the cleanup');
select ok(has_function_privilege('app_server', 'private.delete_stale_ticket_viewers()', 'execute'), '... and it can');

-- The trigger stamps every write with the present, so the test turns it off to
-- make rows that were last seen in the past.
alter table app.ticket_viewers disable trigger ticket_viewers_stamp;
insert into app.ticket_viewers (ticket_id, organization_id, user_id, is_replying, last_seen_at) values
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', false, now() - interval '5 minutes'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', true, now() - interval '61 seconds'),
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', false, now() - interval '59 seconds'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-00000000000c', false, now() - interval '2 hours');
alter table app.ticket_viewers enable trigger ticket_viewers_stamp;
set local role app_server;
select is(private.delete_stale_ticket_viewers(), 3, 'the cleanup removes rows nobody has refreshed for a minute, in every company');
reset role;
select results_eq(
  $$ select u.email::text from app.ticket_viewers v join auth.users u on u.id = v.user_id order by u.email $$,
  $$ values ('alice@example.test'::text), ('bob@example.test') $$,
  '... and keeps the ones refreshed within it');
set local role app_server;
select is(private.delete_stale_ticket_viewers(), 0, 'running it again removes nothing');
reset role;

-- Refreshing a row moves its time to the present, whatever it was --------------------------
alter table app.ticket_viewers disable trigger ticket_viewers_stamp;
update app.ticket_viewers set last_seen_at = now() - interval '10 minutes'
  where user_id = 'b0000000-0000-0000-0000-00000000000b';
alter table app.ticket_viewers enable trigger ticket_viewers_stamp;
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b')
  on conflict (ticket_id, user_id) do update set is_replying = excluded.is_replying $$),
  1::bigint, 'a member who comes back to a ticket after a while refreshes their row');
select is((select last_seen_at from app.ticket_viewers where user_id = 'b0000000-0000-0000-0000-00000000000b'), now(),
  '... and its time is now, though the update never named it');
reset role;

-- Rows go with what they belong to -------------------------------------------------------
insert into app.ticket_viewers (ticket_id, organization_id, user_id) values
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-00000000000c');
delete from auth.users where id = 'e0000000-0000-0000-0000-00000000000e';
select is((select count(*) from app.ticket_viewers where user_id = 'e0000000-0000-0000-0000-00000000000e'), 0::bigint,
  'deleting an account removes its viewer rows');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ select private.delete_workspace() $$), 1::bigint, 'the owner deletes the workspace');
reset role;
select is((select count(*) from app.ticket_viewers where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  '... which removes its viewer rows');
select is((select count(*) from app.ticket_viewers where organization_id = 'a0a00000-0000-0000-0000-000000000001'), 2::bigint,
  '... and leaves other companies'' rows alone');

-- A viewer row cannot outlive its ticket or point at a ticket of another company -----------
select is(
  (select count(*) from pg_constraint where conrelid = 'app.ticket_viewers'::regclass and contype = 'f'
     and conname in ('ticket_viewers_ticket_id_organization_id_fk', 'ticket_viewers_user_id_profiles_id_fk')),
  2::bigint, 'both foreign keys exist');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000002', 'b0b00000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a') $$),
  'ticket_viewers_ticket_id_organization_id_fk', 'even the database owner cannot pair a ticket with another company');
select is(tap.violates($$ insert into app.ticket_viewers (ticket_id, organization_id, user_id)
  values ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', gen_random_uuid()) $$),
  'ticket_viewers_user_id_profiles_id_fk', 'nor name a user who does not exist');

select * from finish();
rollback;
