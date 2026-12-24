-- The sites that may frame a company's form: its owner and admins edit the list
-- and nothing else of the company; agents, other companies and dead sessions
-- change nothing; only bare origins can be stored; app_server can ask for the
-- list of an address.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(27);

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- How many rows a statement changed.
create function tap.rows_changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
-- Stores a list for Beta; the constraint that refuses it, or null.
create function tap.refused(origins text[]) returns text language plpgsql as $$
declare c text;
begin
  update app.organizations set allowed_origins = origins where slug = 'beta';
  return null;
exception when check_violation then
  get stacked diagnostics c = constraint_name;
  return c;
end $$;
grant execute on function tap.as_user(uuid, uuid), tap.rows_changed(text) to public;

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

select is((select allowed_origins from app.organizations where slug = 'acme'), '{}'::text[],
  'a company allows no site until it lists one');

-- What can be stored ----------------------------------------------------------------
select is(tap.refused(array['https://example.com', 'https://shop.example.com:8443',
  'http://localhost', 'http://localhost:5173', 'https://xn--bcher-kva.example']), null,
  'five bare origins are accepted');
select is(tap.refused('{}'), null, 'so is an empty list');
select is(tap.refused(array_fill('https://example.com'::text, array[6])),
  'organizations_allowed_origins', 'six are too many');
select is(tap.refused(array[bad]), 'organizations_allowed_origins',
  format('refused: %s', coalesce(replace(bad, e'\n', '\n'), 'null')))
from unnest(array[
  '*',
  'https://*.example.com',
  'https://example.com/',
  'https://example.com/contact',
  'http://example.com',
  'https://example.com https://evil.test',
  'https://example.com;script-src',
  'https://example.com,https://evil.test',
  e'https://example.com\nhttps://evil.test',
  'https://EXAMPLE.com',
  '',
  null
]) with ordinality as t(bad, n)
order by n;

-- The owner and admins -------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.organizations set allowed_origins = '{https://acme.test}'
  where slug = 'acme' $$), 1::bigint, 'the owner changes the list');
select is(tap.rows_changed($$ update app.organizations set allowed_origins = '{https://evil.test}'
  where slug = 'beta' $$), 0::bigint, '... but not another company''s');
select throws_ok($$ update app.organizations set name = 'Renamed' $$, '42501', null,
  '... and no other column of their own');

select tap.as_user('f0000000-0000-0000-0000-00000000000f', 'f1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.organizations set allowed_origins = '{https://fay.test}' $$),
  1::bigint, 'an admin changes the list, of their own company only');

-- Everyone else -----------------------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.organizations set allowed_origins = '{https://bob.test}' $$),
  0::bigint, 'an agent changes nothing');

select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.organizations set allowed_origins = '{https://carol.test}'
  where slug = 'acme' $$), 0::bigint, 'another company''s owner changes nothing');

select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.organizations set allowed_origins = '{https://erin.test}' $$),
  0::bigint, 'a revoked session changes nothing');

select throws_ok($$ select private.get_frame_origins('acme') $$, '42501', null,
  'a signed-in user cannot call get_frame_origins');

-- The proxy ----------------------------------------------------------------------------
reset role;
-- pgTAP's own functions live in `extensions`, which app_server cannot use.
grant usage on schema extensions to app_server;
grant execute on all functions in schema extensions to app_server;
set local role app_server;
select is(private.get_frame_origins('acme'), array['https://fay.test'],
  'app_server reads the list of an address');
select is(private.get_frame_origins('nobody'), null, 'an address nobody has gives null');
reset role;
select is(has_function_privilege('anon', 'private.get_frame_origins(text)', 'execute'), false,
  'anon cannot call get_frame_origins');

select * from finish();
rollback;
