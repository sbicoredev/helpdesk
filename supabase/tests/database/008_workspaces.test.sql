-- Companies: creating and deleting one, who can see what, and that one
-- company can never read or change another's rows, profiles or pictures.
begin;
select plan(68);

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

-- alice, bob, frank: Acme. carol: Beta. dave: no company. erin: email not
-- verified. frank's session was revoked (he has no session row).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.test',  now(), '{"name":"Dave"}'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.test',  null,  '{"name":"Erin"}'),
  ('f0000000-0000-0000-0000-00000000000f', 'frank@example.test', now(), '{"name":"Frank"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now()),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', now()),
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', now()),
  ('e1000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', now());
insert into storage.objects (bucket_id, name) values
  ('avatars', 'a0000000-0000-0000-0000-00000000000a/1.png'),
  ('avatars', 'b0000000-0000-0000-0000-00000000000b/1.png'),
  ('avatars', 'c0000000-0000-0000-0000-00000000000c/1.png'),
  ('avatars', 'd0000000-0000-0000-0000-00000000000d/1.png');

-- Creating a company ---------------------------------------------------------
select tap.as_anon();
select throws_ok($$ select private.create_workspace('Acme', 'acme') $$, '42501', null,
  'anon cannot create a company');

select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.create_workspace('Erin Co', 'erin-co') $$), '42501',
  'an unverified email cannot create a company');

select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.create_workspace('Frank Co', 'frank-co') $$), '42501',
  'a revoked session cannot create a company');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.create_workspace('A', 'acme') $$),
  'organizations_name_length', 'a one character name is rejected');
select is(tap.violates($$ select private.create_workspace(repeat('x', 61), 'acme') $$),
  'organizations_name_length', 'a 61 character name is rejected');
select is(tap.violates($$ select private.create_workspace('acme.com', 'acme') $$),
  'organizations_name_plain', 'a domain name is rejected as a company name');
select is(tap.violates($$ select private.create_workspace('Visit https://x', 'acme') $$),
  'organizations_name_plain', 'a link is rejected as a company name');
select is(tap.violates($$ select private.create_workspace('www.acme', 'acme') $$),
  'organizations_name_plain', 'a www address is rejected as a company name');
select is(tap.violates($$ select private.create_workspace(' Acme', 'acme') $$),
  'organizations_name_plain', 'a name with surrounding spaces is rejected');
select is(tap.violates($$ select private.create_workspace(E'Acme\nSupport', 'acme') $$),
  'organizations_name_plain', 'a name with a line break is rejected');
select is(tap.violates($$ select private.create_workspace('Acme', 'Acme') $$),
  'organizations_slug_format', 'an upper case slug is rejected');
select is(tap.violates($$ select private.create_workspace('Acme', 'ab') $$),
  'organizations_slug_format', 'a two character slug is rejected');
select is(tap.violates($$ select private.create_workspace('Acme', repeat('a', 41)) $$),
  'organizations_slug_format', 'a 41 character slug is rejected');
select is(tap.violates($$ select private.create_workspace('Acme', 'acme--co') $$),
  'organizations_slug_format', 'a slug with a double hyphen is rejected');
select is(tap.violates($$ select private.create_workspace('Acme', '-acme') $$),
  'organizations_slug_format', 'a slug starting with a hyphen is rejected');
select is(tap.violates($$ select private.create_workspace('Acme', 'acme_co') $$),
  'organizations_slug_format', 'a slug with an underscore is rejected');
select is((select count(*) from app.organizations), 0::bigint,
  'none of the rejected attempts left a company behind');

select isnt(private.create_workspace('Acme Support Ltd.', 'acme'), null,
  'a verified user creates a company');
select is((select role from app.memberships where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'owner', '... and becomes its owner');
select is(tap.violates($$ select private.create_workspace('Second', 'second') $$), 'memberships_pkey',
  'a user already in a company cannot create another');

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select isnt(private.create_workspace('Beta Desk', 'beta'), null, 'a second company can be created');

select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is(tap.violates($$ select private.create_workspace('Other', 'acme') $$), 'organizations_slug_unique',
  'a slug already taken is rejected');

reset role;
insert into app.memberships (user_id, organization_id, role) values
  ('b0000000-0000-0000-0000-00000000000b', (select id from app.organizations where slug = 'acme'), 'agent'),
  ('f0000000-0000-0000-0000-00000000000f', (select id from app.organizations where slug = 'acme'), 'agent');

-- Who is calling -------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(private.current_org_id(), (select id from app.organizations where slug = 'acme'),
  'an owner''s company is found');
select is(private.current_org_role(), 'owner', '... with the owner role');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(private.current_org_role(), 'agent', 'an agent has the agent role');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is(private.current_org_id(), null, 'a user without a company has none');
select is(private.current_org_role(), null, '... and no role');
select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is(private.current_org_id(), null, 'a revoked session has no company');
select is(private.current_org_role(), null, '... and no role');
select tap.as_anon();
select throws_ok($$ select private.current_org_id() $$, '42501', null,
  'anon cannot ask which company it belongs to');

-- Isolation: companies and memberships ---------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is((select array_agg(slug) from app.organizations), array['acme'],
  'a member sees only their own company');
select is((select count(*) from app.memberships), 3::bigint, 'a member sees the memberships of their company');
select is((select count(*) from app.memberships where organization_id <> private.current_org_id()), 0::bigint,
  '... and none of another company');
select throws_ok($$ insert into app.organizations (name, slug) values ('Evil', 'evil') $$, '42501', null,
  'a member cannot insert a company');
select throws_ok($$ update app.organizations set name = 'Renamed' $$, '42501', null,
  'a member cannot rename a company');
select throws_ok($$ delete from app.organizations $$, '42501', null,
  'a member cannot delete a company directly');
select throws_ok($$ insert into app.memberships (user_id, organization_id, role)
  values ('d0000000-0000-0000-0000-00000000000d', private.current_org_id(), 'agent') $$, '42501', null,
  'a member cannot add someone to a company directly');
select throws_ok($$ update app.memberships set role = 'owner' $$, '42501', null,
  'a member cannot change a role directly');
select throws_ok($$ delete from app.memberships $$, '42501', null,
  'a member cannot remove a membership directly');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is((select array_agg(slug) from app.organizations), array['beta'], 'the other company sees only itself');
select is((select count(*) from app.memberships), 1::bigint, '... and only its own membership');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.organizations), 0::bigint, 'a user without a company sees no company');
select is((select count(*) from app.memberships), 0::bigint, '... and no memberships');
select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.organizations), 0::bigint, 'a revoked session sees no company');
select tap.as_anon();
select throws_ok($$ select * from app.organizations $$, '42501', null, 'anon cannot read companies');

-- Isolation: profiles and pictures -------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is((select array_agg(name order by name) from app.profiles), array['Alice', 'Bob', 'Frank'],
  'a member reads the profiles of their colleagues and nobody else''s');
select is(tap.rows_changed($$ update app.profiles set name = 'Pwned' where id = 'b0000000-0000-0000-0000-00000000000b' $$),
  0::bigint, 'a member cannot rename a colleague');
select is((select count(*) from storage.objects where bucket_id = 'avatars'), 2::bigint,
  'a member reads their colleagues'' pictures but not another company''s');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is((select array_agg(name) from app.profiles), array['Carol'], 'the other company reads only its own profile');
select is((select count(*) from storage.objects where bucket_id = 'avatars'), 1::bigint,
  '... and only its own picture');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is((select array_agg(name) from app.profiles), array['Dave'], 'a user without a company reads only their own profile');
select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is((select count(*) from app.profiles), 0::bigint, 'a revoked session reads no profile at all');

-- Deleting a company ---------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.delete_workspace() $$, '42501', 'owner only',
  'an agent cannot delete the company');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.delete_workspace() $$, '42501', 'owner only',
  'a user without a company cannot delete one');

reset role;
select is(tap.violates($$ insert into app.memberships (user_id, organization_id, role)
  values ('d0000000-0000-0000-0000-00000000000d', (select id from app.organizations where slug = 'acme'), 'owner') $$),
  'memberships_one_owner_idx', 'a company cannot have a second owner');
select is(tap.violates($$ insert into app.memberships (user_id, organization_id, role)
  values ('d0000000-0000-0000-0000-00000000000d', (select id from app.organizations where slug = 'acme'), 'boss') $$),
  'memberships_role_check', 'a role must be owner, admin or agent');
select is(tap.violates($$ insert into app.memberships (user_id, organization_id, role)
  values ('b0000000-0000-0000-0000-00000000000b', (select id from app.organizations where slug = 'beta'), 'agent') $$),
  'memberships_pkey', 'a user cannot belong to two companies');
select is(tap.violates($$ delete from auth.users where id = 'a0000000-0000-0000-0000-00000000000a' $$), '23001',
  'an owner''s account cannot be deleted while the company exists');
select lives_ok($$ delete from auth.users where id = 'b0000000-0000-0000-0000-00000000000b' $$,
  'an agent''s account can be deleted');
select is((select count(*) from app.memberships where user_id = 'b0000000-0000-0000-0000-00000000000b'), 0::bigint,
  '... and takes the membership with it');
select is((select count(*) from app.organizations where slug = 'acme'), 1::bigint, '... but not the company');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.delete_workspace() $$, 'the owner deletes the company');
reset role;
select is((select count(*) from app.organizations where slug = 'acme'), 0::bigint, '... which is gone');
select is((select count(*) from app.memberships
  where user_id in ('a0000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-00000000000f')), 0::bigint,
  '... together with every membership in it');
select is((select count(*) from app.organizations where slug = 'beta'), 1::bigint, 'the other company is untouched');
select is((select count(*) from app.memberships
  where user_id = 'c0000000-0000-0000-0000-00000000000c'), 1::bigint, '... and its owner');
select is((select count(*) from app.profiles where id = 'a0000000-0000-0000-0000-00000000000a'), 1::bigint,
  'the former owner keeps their profile');
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select isnt(private.create_workspace('Acme Again', 'acme'), null,
  'the former owner can start again, even with the same address');

select * from finish();
rollback;
