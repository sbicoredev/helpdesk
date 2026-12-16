-- Inviting people into a company: who may invite and revoke, the limits, what the
-- invitee sees and may accept, and that the mail of a closed invitation is not
-- sent. now() is frozen inside a transaction, so every time below is exact.
begin;
select plan(75);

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

-- alice owns Acme, bob is its admin, carol an agent. dave owns Beta. erin, hank,
-- ivy and jack have no company. frank never verified his email. gina's session
-- was revoked (she has no session row). hank's address is stored with capitals.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.test', now(), '{"name":"Carol"}'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.test',  now(), '{"name":"Dave"}'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.test',  now(), '{"name":"Erin"}'),
  ('f0000000-0000-0000-0000-00000000000f', 'frank@example.test', null,  '{"name":"Frank"}'),
  ('90000000-0000-0000-0000-000000000009', 'gina@example.test',  now(), '{"name":"Gina"}'),
  ('80000000-0000-0000-0000-000000000008', 'Hank@Example.Test',  now(), '{"name":"Hank"}'),
  ('70000000-0000-0000-0000-000000000007', 'ivy@example.test',   now(), '{"name":"Ivy"}'),
  ('60000000-0000-0000-0000-000000000006', 'jack@example.test',  now(), '{"name":"Jack"}');
insert into auth.sessions (id, user_id, created_at)
select ('00000000-0000-0000-0000-0000000000' || right(u.id::text, 2))::uuid, u.id, now()
from auth.users u where u.email <> 'gina@example.test';

select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select private.create_workspace('Acme Support', 'acme');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d');
select private.create_workspace('Beta Desk', 'beta');
reset role;
insert into app.memberships (user_id, organization_id, role) values
  ('b0000000-0000-0000-0000-00000000000b', (select id from app.organizations where slug = 'acme'), 'admin'),
  ('c0000000-0000-0000-0000-00000000000c', (select id from app.organizations where slug = 'acme'), 'agent');

create function pg_temp.acme() returns uuid language sql as $$
  select id from app.organizations where slug = 'acme' $$;
-- Finds an invitation whoever is asking: the tests run as users who cannot read
-- the table. The open one if there is one.
create function pg_temp.invitation(addr text, org text default 'acme') returns uuid
language sql security definer as $$
  select i.id from app.invitations i join app.organizations o on o.id = i.organization_id
  where i.email = addr and o.slug = org
  order by (i.accepted_at is null and i.revoked_at is null) desc limit 1 $$;
grant execute on function pg_temp.invitation(text, text) to public;

-- Who may invite whom -------------------------------------------------------
select tap.as_anon();
select throws_ok($$ select private.invite_member('x@example.test', 'agent') $$, '42501', null,
  'anon cannot invite');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e');
select is(tap.violates($$ select private.invite_member('x@example.test', 'agent') $$), '42501',
  'a user without a company cannot invite');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c');
select is(tap.violates($$ select private.invite_member('x@example.test', 'agent') $$), '42501',
  'an agent cannot invite an agent');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b');
select is(tap.violates($$ select private.invite_member('x@example.test', 'admin') $$), '42501',
  'an admin cannot invite an admin');
select is(tap.violates($$ select private.invite_member('x@example.test', 'owner') $$), '42501',
  'an admin cannot invite an owner');
select isnt(private.invite_member('zed@example.test', 'agent'), null, 'an admin can invite an agent');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select isnt(private.invite_member('  Erin@Example.Test ', 'admin'), null, 'the owner can invite an admin');
select isnt(private.invite_member('yan@example.test', 'agent'), null, '... and an agent');
select is(tap.violates($$ select private.invite_member('x@example.test', 'owner') $$), 'invitations_role_check',
  'nobody can be invited as the owner');
select is(tap.violates($$ select private.invite_member('x@example.test', 'boss') $$), 'invitations_role_check',
  'nor as a role that does not exist');
select is(tap.violates($$ select private.invite_member('not an address', 'agent') $$), 'invitations_email_format',
  'something that is not an address is rejected');
select is(tap.violates($$ select private.invite_member(repeat('a', 250) || '@example.test', 'agent') $$),
  'invitations_email_format', 'an address over 254 characters is rejected');

-- What an invitation does ---------------------------------------------------
reset role;
select is((select email from app.invitations where id = pg_temp.invitation('erin@example.test')),
  'erin@example.test', 'the address is stored trimmed and in lower case');
select results_eq(
  $$ select e.kind, e.recipient, e.status, o.slug from app.outbound_emails e
     join app.organizations o on o.id = e.organization_id
     where e.invitation_id = pg_temp.invitation('erin@example.test') $$,
  $$ values ('invitation'::text, 'erin@example.test'::text, 'pending'::text, 'acme'::text) $$,
  'it queued exactly one mail, for that address, in the same company');
select is((select expires_at from app.invitations where id = pg_temp.invitation('erin@example.test')),
  now() + interval '7 days', 'it is valid for 7 days');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ select private.invite_member('erin@example.test', 'agent') $$), 'invitations_open_email_idx',
  'the same address cannot be invited twice while an invitation is open');
select is(tap.violates($$ select private.invite_member('ERIN@example.test', 'agent') $$), 'invitations_open_email_idx',
  '... whatever its capitals');
select is(tap.violates($$ select private.invite_member('Carol@example.test', 'agent') $$), 'memberships_pkey',
  'a member of the company cannot be invited to it');
select is(tap.violates($$ select private.invite_member('alice@example.test', 'admin') $$), 'memberships_pkey',
  '... the owner included');
select lives_ok($$ select private.invite_member('dave@example.test', 'agent') $$,
  'someone who is in another company can be invited: whether they are is not revealed');

reset role;
update app.invitations set expires_at = now() - interval '1 minute' where id = pg_temp.invitation('zed@example.test');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select private.invite_member('zed@example.test', 'agent') $$,
  'an address whose invitation ran out can be invited again');
reset role;
select is((select count(*) from app.invitations where email = 'zed@example.test'), 2::bigint,
  '... which keeps the old invitation, closed');
select is((select count(*) from app.invitations where email = 'zed@example.test' and revoked_at is not null),
  1::bigint, '... as revoked');

-- Limits ----------------------------------------------------------------------
-- Acme has 4 open invitations by now (erin, yan, dave and zed). Fill up to 20.
select is((select count(*) from app.invitations
  where organization_id = pg_temp.acme() and accepted_at is null and revoked_at is null and expires_at > now()),
  4::bigint, 'Acme has 4 open invitations');
insert into app.invitations (organization_id, email, role)
select pg_temp.acme(), 'filler' || i || '@example.test', 'agent' from generate_series(1, 16) i;
select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ select private.invite_member('one-too-many@example.test', 'agent') $$),
  'invitations_open_limit', 'a company cannot have more than 20 open invitations');
reset role;
select is((select count(*) from app.invitations where email = 'one-too-many@example.test'), 0::bigint,
  '... and the refused one left no invitation behind');
select is((select count(*) from app.outbound_emails where recipient = 'one-too-many@example.test'), 0::bigint,
  '... and no mail');
delete from app.invitations where email like 'filler%';

insert into app.outbound_emails (organization_id, kind, recipient, created_at)
select (select id from app.organizations where slug = 'beta'), 'invitation', 'busy@example.test', now() - make_interval(hours => i * 6)
from generate_series(0, 2) i;
select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ select private.invite_member('busy@example.test', 'agent') $$),
  'invitations_recipient_limit', 'an address that got 3 invitation mails in 24 hours gets no more, from any company');
reset role;
select is((select count(*) from app.invitations where email = 'busy@example.test'), 0::bigint,
  '... and the refused one left no invitation behind');
update app.outbound_emails set created_at = now() - interval '25 hours' where recipient = 'busy@example.test';
select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select private.invite_member('busy@example.test', 'agent') $$,
  'mail older than 24 hours does not count');
reset role;
delete from app.outbound_emails where invitation_id is null;

-- Who sees the invitations -----------------------------------------------------

select tap.as_user('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d');
select isnt(private.invite_member('beta-zed@example.test', 'agent'), null, 'Beta invites someone too');
select is((select count(*) from app.invitations), 1::bigint, 'Beta''s owner sees Beta''s invitation and none of Acme''s');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select is((select count(*) from app.invitations where organization_id <> pg_temp.acme()), 0::bigint,
  'the owner sees no invitation of another company');
select is((select count(*) from app.invitations), 6::bigint, '... and all of their own, closed ones included');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b');
select is((select count(*) from app.invitations), 6::bigint, 'an admin sees them too');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c');
select is((select count(*) from app.invitations), 0::bigint, 'an agent sees none');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e');
select is((select count(*) from app.invitations), 0::bigint, 'the invitee cannot read the table: they have no company');

select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ insert into app.invitations (organization_id, email, role) values (private.current_org_id(), 'direct@example.test', 'agent') $$),
  '42501', 'nobody can insert an invitation directly');
select is(tap.violates($$ update app.invitations set role = 'admin' $$), '42501', '... nor change one');
select is(tap.violates($$ delete from app.invitations $$), '42501', '... nor delete one');
select is(tap.violates($$ insert into app.outbound_emails (organization_id, kind, recipient) values (private.current_org_id(), 'invitation', 'x@example.test') $$),
  '42501', 'nor queue a mail by hand');

-- The invitee ------------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select isnt(private.invite_member('hank@example.test', 'agent'), null, 'hank is invited, in lower case');
select isnt(private.invite_member('ivy@example.test', 'agent'), null, 'so are ivy and jack and the unverified and revoked-session users');
select private.invite_member('jack@example.test', 'agent');
select private.invite_member('frank@example.test', 'agent');
select private.invite_member('gina@example.test', 'agent');
reset role;

select tap.as_anon();
select throws_ok($$ select * from private.pending_invitations() $$, '42501', null, 'anon cannot list invitations');
select throws_ok($$ select private.accept_invitation(gen_random_uuid()) $$, '42501', null, 'anon cannot accept one');

select tap.as_user('e0000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e');
select results_eq($$ select organization_name, invited_role from private.pending_invitations() $$,
  $$ values ('Acme Support'::text, 'admin'::text) $$,
  'erin sees her invitation, with the company name and role, and nobody else''s');
select tap.as_user('80000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000008');
select is((select count(*) from private.pending_invitations()), 1::bigint,
  'an address stored with capitals still matches its invitation');
select tap.as_user('f0000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000f');
select is((select count(*) from private.pending_invitations()), 0::bigint, 'an unverified address sees nothing');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('frank@example.test')) $$),
  '42501', '... and cannot accept');
select tap.as_user('90000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000009');
select is((select count(*) from private.pending_invitations()), 0::bigint, 'a revoked session sees nothing');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('gina@example.test')) $$),
  '42501', '... and cannot accept');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c');
select is((select count(*) from private.pending_invitations()), 0::bigint, 'a member of a company sees nothing');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('dave@example.test')) $$),
  'memberships_pkey', 'a member of a company cannot accept an invitation to another');

-- Accepting ----------------------------------------------------------------------
select tap.as_user('e0000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('hank@example.test')) $$),
  'P0002', 'an invitation for another address cannot be accepted, even by id');
select tap.as_user('80000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000008');
select is(private.accept_invitation(pg_temp.invitation('hank@example.test')), pg_temp.acme(),
  'hank accepts and gets the company back');
reset role;
select results_eq($$ select role, organization_id from app.memberships where user_id = '80000000-0000-0000-0000-000000000008' $$,
  $$ select 'agent'::text, pg_temp.acme() $$, '... with the role he was invited as');
select isnt((select accepted_at from app.invitations where email = 'hank@example.test'), null,
  '... and the invitation is closed');
select tap.as_user('80000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000008');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('hank@example.test')) $$),
  'memberships_pkey', 'he cannot take it twice');
select is((select count(*) from private.pending_invitations()), 0::bigint, '... and it is no longer listed');

reset role;
update app.invitations set expires_at = now() - interval '1 second' where email = 'ivy@example.test';
select tap.as_user('70000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000007');
select is((select count(*) from private.pending_invitations()), 0::bigint, 'an invitation that ran out is not listed');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('ivy@example.test')) $$),
  'P0002', '... and cannot be accepted');

-- Revoking -------------------------------------------------------------------------
select tap.as_anon();
select throws_ok($$ select private.revoke_invitation(gen_random_uuid()) $$, '42501', null, 'anon cannot revoke');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c');
select is(tap.violates($$ select private.revoke_invitation(pg_temp.invitation('erin@example.test')) $$), '42501',
  'an agent cannot revoke');
select tap.as_user('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b');
select is(tap.violates($$ select private.revoke_invitation(pg_temp.invitation('erin@example.test')) $$), '42501',
  'an admin cannot revoke an invitation to be admin');
select lives_ok($$ select private.revoke_invitation(pg_temp.invitation('yan@example.test')) $$,
  'an admin can revoke an invitation to be agent');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d');
select is(tap.violates($$ select private.revoke_invitation(pg_temp.invitation('erin@example.test')) $$), 'P0002',
  'another company''s owner cannot find it');
select tap.as_user('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select private.revoke_invitation(pg_temp.invitation('erin@example.test')) $$,
  'the owner can revoke any');
select is(tap.violates($$ select private.revoke_invitation(pg_temp.invitation('erin@example.test')) $$), 'P0002',
  'a closed invitation cannot be revoked again');
select is(tap.violates($$ select private.revoke_invitation(pg_temp.invitation('hank@example.test')) $$), 'P0002',
  'nor an accepted one');
select private.revoke_invitation(pg_temp.invitation('jack@example.test'));
select tap.as_user('e0000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000e');
select is((select count(*) from private.pending_invitations()), 0::bigint, 'a revoked invitation is not listed');
select tap.as_user('60000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000006');
select is(tap.violates($$ select private.accept_invitation(pg_temp.invitation('jack@example.test')) $$), 'P0002',
  '... and cannot be accepted');

-- Mail for a closed invitation is not sent ---------------------------------------------
reset role;
select results_eq($$ select recipient from private.claim_due_emails(100) order by recipient $$,
  $$ values ('beta-zed@example.test'), ('busy@example.test'), ('dave@example.test'), ('frank@example.test'),
            ('gina@example.test'), ('zed@example.test') $$,
  'only mail for invitations that are still open is handed out');
select is((select count(*) from app.outbound_emails where status = 'failed' and last_error = 'invitation closed'),
  6::bigint, 'the rest was closed as failed: revoked, replaced, accepted and expired invitations');
select is((select count(*) from app.outbound_emails where recipient = 'hank@example.test' and status = 'failed'), 1::bigint,
  'including the mail of the one that was accepted');

-- A company's invitations go with it --------------------------------------------------
select tap.as_user('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d');
select private.delete_workspace();
reset role;
select is((select count(*) from app.invitations i join app.organizations o on o.id = i.organization_id where o.slug = 'beta') +
  (select count(*) from app.outbound_emails where recipient = 'beta-zed@example.test'), 0::bigint,
  'deleting a company removes its invitations and their mail');

select * from finish();
rollback;
