-- Changing a member's role and removing members: who may do either to whom, and
-- that a removed member keeps their account but loses the company.
begin;
select plan(40);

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
-- Rows touched by a data-changing statement, run as the current role.
create function tap.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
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
grant execute on function tap.as_user(uuid, uuid, jsonb), tap.as_anon(), tap.rows_changed(text),
  tap.violates(text) to public;

-- alice owns Acme, bob and cara are admins, carol and cole agents. dave owns
-- Beta, with the agent dina. erin has no company.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('b1000000-0000-0000-0000-0000000000b1', 'cara@example.test',  now(), '{"name":"Cara"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}'),
  ('c1000000-0000-0000-0000-0000000000c1', 'cole@example.test',  now(), '{"name":"Cole"}'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.test',  now(), '{"name":"Dave"}'),
  ('d1000000-0000-0000-0000-0000000000d1', 'dina@example.test',  now(), '{"name":"Dina"}'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.test',  now(), '{"name":"Erin"}');
insert into auth.sessions (id, user_id, created_at) select u.id, u.id, now() from auth.users u;

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a');
select private.create_workspace('Acme Support', 'acme');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd0000000-0000-0000-0000-00000000000d');
select private.create_workspace('Beta Desk', 'beta');
reset role;
insert into app.memberships (user_id, organization_id, role) values
  ('b0000000-0000-0000-0000-00000000000b', (select id from app.organizations where slug = 'acme'), 'admin'),
  ('b1000000-0000-0000-0000-0000000000b1', (select id from app.organizations where slug = 'acme'), 'admin'),
  ('c0000000-0000-0000-0000-00000000000c', (select id from app.organizations where slug = 'acme'), 'agent'),
  ('c1000000-0000-0000-0000-0000000000c1', (select id from app.organizations where slug = 'acme'), 'agent'),
  ('d1000000-0000-0000-0000-0000000000d1', (select id from app.organizations where slug = 'beta'), 'agent');

-- Reads a role whoever is asking: the tests run as users who see one company.
create function pg_temp.role_of(uid uuid) returns text language sql security definer as $$
  select role from app.memberships where user_id = uid $$;
grant execute on function pg_temp.role_of(uuid) to public;

-- Changing a role -------------------------------------------------------------
select tap.as_anon();
select throws_ok($$ select private.change_member_role(gen_random_uuid(), 'agent') $$, '42501', null,
  'anon cannot change a role');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e0000000-0000-0000-0000-00000000000e');
select is(tap.violates($$ select private.change_member_role('c0000000-0000-0000-0000-00000000000c', 'admin') $$), '42501',
  'a user without a company cannot change a role');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c0000000-0000-0000-0000-00000000000c');
select is(tap.violates($$ select private.change_member_role('c1000000-0000-0000-0000-0000000000c1', 'admin') $$), '42501',
  'an agent cannot promote anyone');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b');
select is(tap.violates($$ select private.change_member_role('c0000000-0000-0000-0000-00000000000c', 'admin') $$), '42501',
  'an admin cannot promote an agent');
select is(tap.violates($$ select private.change_member_role('b1000000-0000-0000-0000-0000000000b1', 'agent') $$), '42501',
  '... nor demote an admin');
select is(tap.violates($$ select private.change_member_role('b0000000-0000-0000-0000-00000000000b', 'agent') $$), '42501',
  '... nor themself');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a');
select lives_ok($$ select private.change_member_role('c0000000-0000-0000-0000-00000000000c', 'admin') $$,
  'the owner promotes an agent');
select is(pg_temp.role_of('c0000000-0000-0000-0000-00000000000c'), 'admin', '... who is an admin now');
select lives_ok($$ select private.change_member_role('c0000000-0000-0000-0000-00000000000c', 'agent') $$,
  'and demotes them again');
select is(pg_temp.role_of('c0000000-0000-0000-0000-00000000000c'), 'agent', '... to agent');
select is(tap.violates($$ select private.change_member_role('c0000000-0000-0000-0000-00000000000c', 'owner') $$), '22023',
  'nobody can be made the owner');
select is(tap.violates($$ select private.change_member_role('c0000000-0000-0000-0000-00000000000c', 'boss') $$), '22023',
  'nor given a role that does not exist');
select is(tap.violates($$ select private.change_member_role('a0000000-0000-0000-0000-00000000000a', 'agent') $$), 'P0002',
  'the owner cannot demote themself');
select is(pg_temp.role_of('a0000000-0000-0000-0000-00000000000a'), 'owner', '... and stays the owner');
select is(tap.violates($$ select private.change_member_role('d1000000-0000-0000-0000-0000000000d1', 'admin') $$), 'P0002',
  'a member of another company cannot be found');
select is(pg_temp.role_of('d1000000-0000-0000-0000-0000000000d1'), 'agent', '... and is unchanged');
select is(tap.violates($$ select private.change_member_role('e0000000-0000-0000-0000-00000000000e', 'agent') $$), 'P0002',
  'someone without a company cannot be found either');

-- Removing a member ------------------------------------------------------------
select tap.as_anon();
select throws_ok($$ select private.remove_member(gen_random_uuid()) $$, '42501', null, 'anon cannot remove anyone');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e0000000-0000-0000-0000-00000000000e');
select is(tap.violates($$ select private.remove_member('c0000000-0000-0000-0000-00000000000c') $$), '42501',
  'a user without a company cannot remove anyone');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c0000000-0000-0000-0000-00000000000c');
select is(tap.violates($$ select private.remove_member('c1000000-0000-0000-0000-0000000000c1') $$), '42501',
  'an agent cannot remove an agent');
select is(tap.violates($$ select private.remove_member('c0000000-0000-0000-0000-00000000000c') $$), '42501',
  '... nor themself');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b');
select is(tap.violates($$ select private.remove_member('b1000000-0000-0000-0000-0000000000b1') $$), '42501',
  'an admin cannot remove another admin');
select is(tap.violates($$ select private.remove_member('a0000000-0000-0000-0000-00000000000a') $$), '23001',
  '... nor the owner');
select is(tap.violates($$ select private.remove_member('b0000000-0000-0000-0000-00000000000b') $$), '23001',
  '... nor themself');
select is(tap.violates($$ select private.remove_member('d1000000-0000-0000-0000-0000000000d1') $$), 'P0002',
  '... nor find a member of another company');
select is(tap.violates($$ select private.remove_member(gen_random_uuid()) $$), 'P0002',
  '... nor someone who is not a member');
select lives_ok($$ select private.remove_member('c0000000-0000-0000-0000-00000000000c') $$,
  'an admin removes an agent');
select is(pg_temp.role_of('c0000000-0000-0000-0000-00000000000c'), null, '... who has no membership any more');

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c0000000-0000-0000-0000-00000000000c');
select is(private.current_org_id(), null, 'the removed member no longer belongs to any company');
select is((select count(*) from app.memberships), 0::bigint, '... and reads no membership');
select is((select count(*) from app.profiles where id <> 'c0000000-0000-0000-0000-00000000000c'), 0::bigint,
  '... nor the profile of anyone else');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ select private.remove_member('a0000000-0000-0000-0000-00000000000a') $$), '23001',
  'the owner cannot remove themself');
select lives_ok($$ select private.remove_member('b1000000-0000-0000-0000-0000000000b1') $$, 'the owner removes an admin');
select lives_ok($$ select private.remove_member('c1000000-0000-0000-0000-0000000000c1') $$, '... and an agent');
select is((select count(*) from app.memberships), 2::bigint, 'alice and bob are what is left of Acme');
select is(tap.violates($$ select private.remove_member('d1000000-0000-0000-0000-0000000000d1') $$), 'P0002',
  'Acme''s owner cannot reach Beta''s members');
reset role;
select is(pg_temp.role_of('d1000000-0000-0000-0000-0000000000d1'), 'agent', 'Beta is untouched');
select is((select count(*) from app.profiles), 8::bigint, 'removing a member never deletes their account');

-- Nobody writes memberships directly ----------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ update app.memberships set role = 'admin' where user_id = 'b0000000-0000-0000-0000-00000000000b' $$), '42501',
  'the owner cannot update a membership directly');
select is(tap.violates($$ delete from app.memberships where user_id = 'b0000000-0000-0000-0000-00000000000b' $$), '42501',
  '... nor delete one');

select * from finish();
rollback;
