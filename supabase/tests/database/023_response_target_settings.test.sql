-- Editing a company's response targets: the owner and the admins change the two
-- numbers of their own company's rows and nothing else; agents, other
-- companies and dead sessions change nothing; the table constraints hold.
begin;
select plan(20);

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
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
-- How many rows a statement changed.
create function tap.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function tap.as_user(uuid, uuid), tap.violates(text), tap.rows_changed(text) to public;

-- alice owns Acme, fay is its admin and bob its agent; erin is an Acme admin
-- whose session was revoked. carol owns Beta.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('f0000000-0000-0000-0000-00000000000f', 'fay@example.test',   now(), '{"name":"Fay"}'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.test',  now(), '{"name":"Erin"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now()),
  ('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('f0000000-0000-0000-0000-00000000000f', 'a0a00000-0000-0000-0000-000000000001', 'admin'),
  ('b0000000-0000-0000-0000-00000000000b', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('e0000000-0000-0000-0000-00000000000e', 'a0a00000-0000-0000-0000-000000000001', 'admin'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- The grant ----------------------------------------------------------------------
select is(
  (select array_agg(a.attname::text order by a.attname)
   from pg_attribute a
   where a.attrelid = 'app.response_targets'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', 'app.response_targets', a.attname, 'update')),
  array['first_response_minutes', 'resolution_minutes'],
  'authenticated can update only the two minute columns');

-- The owner and admins -------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 30, resolution_minutes = 600
  where priority = 'urgent' $$), 1::bigint, 'the owner changes a target of their company');
select results_eq(
  $$ select first_response_minutes, resolution_minutes from app.response_targets where priority = 'urgent'
     and organization_id = 'a0a00000-0000-0000-0000-000000000001' $$,
  $$ values (30, 600) $$, '... and it is stored');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 1 $$), 4::bigint,
  'an update with no filter reaches the four rows of their company');
select is((select count(*) from app.response_targets where first_response_minutes = 1), 4::bigint,
  '... and the four are changed');
reset role;
select is((select count(*) from app.response_targets where organization_id = 'b0b00000-0000-0000-0000-000000000002' and first_response_minutes = 1),
  0::bigint, '... and no row of another company');

select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 90, resolution_minutes = 1000
  where priority = 'normal' $$), 1::bigint, 'an admin changes a target too');
reset role;

-- Nobody else ----------------------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 5 $$), 0::bigint,
  'an agent changes nothing');
reset role;
select is((select count(*) from app.response_targets where first_response_minutes = 5), 0::bigint,
  '... as the table shows');

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 7
  where organization_id = 'a0a00000-0000-0000-0000-000000000001' $$), 0::bigint,
  'the owner of another company cannot change these rows');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 7 $$), 4::bigint,
  '... only their own');
reset role;

select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-0000000000ee');
select is(tap.rows_changed($$ update app.response_targets set first_response_minutes = 6 $$), 0::bigint,
  'an admin whose session was revoked changes nothing');
reset role;

-- Only the numbers -------------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ update app.response_targets set priority = 'low' where priority = 'urgent' $$), '42501',
  'the priority of a row cannot be changed');
select is(tap.violates($$ update app.response_targets set organization_id = 'b0b00000-0000-0000-0000-000000000002' $$), '42501',
  '... nor its company');
select is(tap.violates($$ insert into app.response_targets values ('a0a00000-0000-0000-0000-000000000001', 'low', 1, 2) $$), '42501',
  'a row cannot be added');
select is(tap.violates($$ delete from app.response_targets $$), '42501', '... or removed');

-- The table constraints -----------------------------------------------------------------
select is(tap.violates($$ update app.response_targets set first_response_minutes = 0 where priority = 'low' $$),
  'response_targets_first_response_range', 'a first-reply target needs at least a minute');
select is(tap.violates($$ update app.response_targets set resolution_minutes = 43201 where priority = 'low' $$),
  'response_targets_resolution_range', '... and a resolution target at most 30 days');
select is(tap.violates($$ update app.response_targets set first_response_minutes = 500, resolution_minutes = 400 where priority = 'low' $$),
  'response_targets_first_before_resolution', 'a first reply cannot be due after the resolution');
reset role;

-- A ticket filed afterwards uses the new numbers -------------------------------------------
insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
values ('a0a00000-0000-0000-0000-000000000001', 1, 'After the change', 'Pat', 'pat@example.test');
select results_eq(
  $$ select first_response_target_seconds, resolution_target_seconds from app.tickets $$,
  $$ values (5400, 60000) $$, 'a ticket filed after an edit copies the edited targets');

select * from finish();
rollback;
