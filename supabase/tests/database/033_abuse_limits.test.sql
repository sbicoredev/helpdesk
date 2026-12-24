-- What stops the app's mail and invitations being abused: the mail limits
-- outlive a deleted company, a company name cannot be churned to get a new
-- allowance, and whoever loses the right to invite loses their open invitations.
-- now() is frozen inside a transaction, so every time below is exact.
begin;
-- Lets this test `set role app_server`: since PostgreSQL 16 the role that
-- creates another may administer it, not switch to it. Rolled back at the end.
grant app_server to postgres with set true;
select plan(20);

create schema tap;
grant usage on schema tap to public;
-- pgTAP lives in `extensions`, which app_server cannot use.
grant usage on schema extensions to app_server;
grant execute on all functions in schema extensions to app_server;
create function tap.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid,
    'session_id', '1' || substr(uid::text, 2), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tap.violates(stmt text) returns text language plpgsql as $$
declare hit text;
begin
  execute stmt;
  return 'nothing';
exception when others then
  get stacked diagnostics hit = constraint_name;
  return coalesce(nullif(hit, ''), sqlstate);
end $$;
grant execute on function tap.as_user(uuid), tap.violates(text) to public;

-- a: a sender, o: an owner, b: an admin, c: b's second account, d: an agent
insert into auth.users (id, email, email_confirmed_at)
select (x || '0000000-0000-0000-0000-00000000000' || x)::uuid, x || '@example.test', now()
from unnest(array['a', 'b', 'c', 'd', 'f']) x;
-- Supabase gives created_at no default, and a session without it is not active.
insert into auth.sessions (id, user_id, created_at)
select ('1' || substr(id::text, 2))::uuid, id, now() from auth.users where email like '_@example.test';

-- Companies per account ---------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a');
select private.create_workspace('One', 'one');
reset role;

-- Its mail: 2 sent, 1 handed out and not settled, 1 still waiting.
insert into app.outbound_emails (organization_id, kind, recipient, status, attempts, sent_at, next_attempt_at)
select o.id, 'invitation', v.recipient, v.status, v.attempts, v.sent_at, now() + v.due
from app.organizations o, (values
  ('s1@target.test', 'sent', 1, now(), interval '0'),
  ('s2@target.test', 'sent', 1, now(), interval '0'),
  ('going@target.test', 'pending', 1, null, interval '2 minutes'),
  ('waiting@target.test', 'pending', 0, null, interval '0')
) v(recipient, status, attempts, sent_at, due)
where o.slug = 'one';

select tap.as_user('a0000000-0000-0000-0000-00000000000a');
select private.delete_workspace();
reset role;

select is((select count(*) from app.outbound_emails), 0::bigint, 'deleting a company still deletes its mail');
select is((select count(*) from app.deleted_emails), 4::bigint, '... and remembers each one');
select is((select count(*) from app.deleted_emails where sent_at is not null), 3::bigint,
  '... counting what was sent or already on its way');
select is((select count(*) from private.mail_history where status = 'sent'), 3::bigint,
  '... where the limits can see it');

select tap.as_user('a0000000-0000-0000-0000-00000000000a');
select lives_ok($$ select private.create_workspace('Two', 'two') $$, 'a second company in a day');
select private.delete_workspace();
select lives_ok($$ select private.create_workspace('Three', 'three') $$, 'and a third');
select private.delete_workspace();
select is(tap.violates($$ select private.create_workspace('Four', 'four') $$),
  'workspaces_creation_limit', 'but not a fourth');
reset role;
update app.workspace_creations set created_at = now() - interval '25 hours';
select tap.as_user('a0000000-0000-0000-0000-00000000000a');
select lives_ok($$ select private.create_workspace('Four', 'four') $$, 'a day later there is room again');
reset role;

-- The daily total counts deleted mail -------------------------------------------
insert into app.deleted_emails (id, organization_id, kind, recipient, created_at, sent_at)
select gen_random_uuid(), gen_random_uuid(), 'invitation', 'n' || i || '@target.test', now(), now()
from generate_series(1, 197) i;
insert into app.outbound_emails (organization_id, kind, recipient)
select id, 'invitation', 'late@target.test' from app.organizations where slug = 'four';
select is((select count(*) from private.claim_due_emails(10)), 0::bigint,
  '200 mails in a day is the total, deleted or not');
update app.deleted_emails set created_at = now() - interval '25 hours', sent_at = now() - interval '25 hours';
select is((select count(*) from private.claim_due_emails(10)), 1::bigint, 'after a day it moves on');
select is((select count(*) from app.deleted_emails), 0::bigint, '... and forgets what no longer counts');

-- The limits per address count deleted mail -------------------------------------
insert into app.deleted_emails (id, organization_id, kind, recipient, created_at)
select gen_random_uuid(), gen_random_uuid(), k, 'v@target.test', now()
from unnest(array['invitation', 'ticket_confirmation']) k, generate_series(1, 3);
select tap.as_user('a0000000-0000-0000-0000-00000000000a');
select is(tap.violates($$ select private.invite_member('v@target.test', 'agent') $$),
  'invitations_recipient_limit', 'invitations to one address stay limited');
reset role;
set local role app_server;
select is(tap.violates($$ select private.submit_ticket('four', 'V', 'v@target.test', 'Hi', 'Hello') $$),
  'tickets_recipient_limit', '... and so do confirmations');
reset role;

-- Losing the right to invite ----------------------------------------------------
select tap.as_user('f0000000-0000-0000-0000-00000000000f');
select private.create_workspace('Good Co', 'good-co');
reset role;
insert into app.memberships (user_id, organization_id, role)
select 'b0000000-0000-0000-0000-00000000000b', id, 'admin' from app.organizations where slug = 'good-co';

select tap.as_user('b0000000-0000-0000-0000-00000000000b');
select private.invite_member('c@example.test', 'agent');
reset role;
select is((select invited_by from app.invitations where email = 'c@example.test'),
  'b0000000-0000-0000-0000-00000000000b'::uuid, 'an invitation records who sent it');
select tap.as_user('f0000000-0000-0000-0000-00000000000f');
select private.invite_member('d@example.test', 'agent');
select private.change_member_role('b0000000-0000-0000-0000-00000000000b', 'agent');
reset role;
select isnt((select revoked_at from app.invitations where email = 'c@example.test'), null,
  'demoting an admin to agent takes back what they sent');
select is((select revoked_at from app.invitations where email = 'd@example.test'), null,
  '... and nothing anyone else sent');

select tap.as_user('f0000000-0000-0000-0000-00000000000f');
select private.change_member_role('b0000000-0000-0000-0000-00000000000b', 'admin');
select tap.as_user('b0000000-0000-0000-0000-00000000000b');
select private.invite_member('second@example.test', 'agent');
select tap.as_user('f0000000-0000-0000-0000-00000000000f');
select private.remove_member('b0000000-0000-0000-0000-00000000000b');
reset role;
select is((select count(*) from app.invitations where email = 'second@example.test' and revoked_at is null),
  0::bigint, 'removing an admin takes back what they sent');
select is((select count(*) from app.invitations where email = 'd@example.test' and revoked_at is null),
  1::bigint, '... and nothing anyone else sent');

-- Deleting the account does the same as removing the member.
insert into app.memberships (user_id, organization_id, role)
select 'b0000000-0000-0000-0000-00000000000b', id, 'admin' from app.organizations where slug = 'good-co';
select tap.as_user('b0000000-0000-0000-0000-00000000000b');
select private.invite_member('third@example.test', 'agent');
reset role;
delete from auth.users where id = 'b0000000-0000-0000-0000-00000000000b';
select is((select count(*) from app.invitations where email = 'third@example.test' and revoked_at is null),
  0::bigint, 'so does deleting their account');

-- Who may touch the new tables ---------------------------------------------------
select is(
  (select count(*) from unnest(array['anon', 'authenticated', 'service_role', 'app_server']) r,
     unnest(array['app.deleted_emails', 'app.workspace_creations', 'private.mail_history']) t,
     unnest(array['select', 'insert', 'update', 'delete']) p
   where has_table_privilege(r, t, p)),
  0::bigint, 'no role the app or the API uses can touch them');

select * from finish();
rollback;
