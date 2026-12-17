-- Working a ticket: members of a company change its status, priority and
-- assignee and nothing else; the assignee is always a colleague; a change counts
-- as activity and saving the same values does not; whoever leaves a company
-- leaves its tickets.
begin;
select plan(34);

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

-- alice owns Acme; bob and fay are its agents. carol owns Beta. dave is in no
-- company. erin is an Acme agent whose session was revoked (no session row).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('f0000000-0000-0000-0000-00000000000f', 'fay@example.test',   now(), '{"name":"Fay"}'),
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
  ('f0000000-0000-0000-0000-00000000000f', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('e0000000-0000-0000-0000-00000000000e', 'a0a00000-0000-0000-0000-000000000001', 'agent'),
  ('c0000000-0000-0000-0000-00000000000c', 'b0b00000-0000-0000-0000-000000000002', 'owner');

-- Two Acme tickets and one Beta ticket, all last active an hour ago.
insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email, updated_at) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Printer on fire', 'Pat', 'pat@example.test', now() - interval '1 hour'),
  ('a7000000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Invoice question', 'Quinn', 'quinn@example.test', now() - interval '1 hour'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Beta only', 'Rae', 'rae@example.test', now() - interval '1 hour');

-- Status and priority ------------------------------------------------------------
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.tickets set status = 'resolved', priority = 'urgent'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 1::bigint,
  'an agent changes the status and priority of a ticket of their company');
select is((select status || '/' || priority from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'),
  'resolved/urgent', '... which take effect');
select is((select updated_at from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), now(),
  '... and count as the latest activity of the ticket');
select is(tap.violates($$ update app.tickets set status = 'closed' $$), 'tickets_status_check',
  'a status that does not exist is refused');
select is(tap.violates($$ update app.tickets set priority = 'critical' $$), 'tickets_priority_check',
  '... and so is a priority');

-- Saving what is already there is not activity.
reset role;
update app.tickets set updated_at = now() - interval '1 hour' where id = 'a7000000-0000-0000-0000-000000000002';
select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.tickets set status = 'open', priority = 'normal'
  where id = 'a7000000-0000-0000-0000-000000000002' $$), 1::bigint,
  'saving the values a ticket already has succeeds');
select is((select updated_at from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), now() - interval '1 hour',
  '... and does not move the ticket up the list');

-- The assignee ---------------------------------------------------------------------
select is(tap.rows_changed($$ update app.tickets set assignee_id = 'b0000000-0000-0000-0000-00000000000b'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 1::bigint,
  'an agent assigns a ticket to themself');
select is(tap.rows_changed($$ update app.tickets set assignee_id = 'a0000000-0000-0000-0000-00000000000a'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 1::bigint,
  '... or to a colleague');
select is(tap.rows_changed($$ update app.tickets set assignee_id = null
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 1::bigint,
  '... or to nobody');
select is(tap.violates($$ update app.tickets set assignee_id = 'c0000000-0000-0000-0000-00000000000c'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 'tickets_assignee_member',
  'a member of another company cannot be the assignee');
select is(tap.violates($$ update app.tickets set assignee_id = 'd0000000-0000-0000-0000-00000000000d'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 'tickets_assignee_member',
  '... nor someone in no company');
select is(tap.violates($$ update app.tickets set assignee_id = '99999999-0000-0000-0000-000000000009'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 'tickets_assignee_member',
  '... nor someone who does not exist');
select is((select assignee_id from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), null,
  'a refused assignment leaves the ticket as it was');

-- Nothing else ---------------------------------------------------------------------
select is(tap.violates($$ update app.tickets set subject = 'Edited' $$), '42501', 'an agent cannot edit the subject');
select is(tap.violates($$ update app.tickets set requester_email = 'evil@example.test' $$), '42501', '... the customer''s address');
select is(tap.violates($$ update app.tickets set organization_id = 'b0b00000-0000-0000-0000-000000000002' $$), '42501',
  '... move a ticket to another company');
select is(tap.violates($$ update app.tickets set updated_at = now() + interval '1 year' $$), '42501',
  '... or set the time of the latest activity');
select is(tap.violates($$ delete from app.tickets $$), '42501', '... or delete a ticket');
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Mine', 'Me', 'me@example.test') $$), '42501',
  '... or create one');

-- Whose tickets --------------------------------------------------------------------
select is(tap.rows_changed($$ update app.tickets set status = 'resolved'
  where id = 'b7000000-0000-0000-0000-000000000001' $$), 0::bigint,
  'a ticket of another company is not there to change');
select tap.as_user('c0000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.tickets set status = 'resolved'
  where id = 'a7000000-0000-0000-0000-000000000001' $$), 0::bigint,
  '... in either direction');
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.tickets set status = 'resolved' $$), 0::bigint,
  'someone in no company changes nothing');
select tap.as_user('e0000000-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000001');
select is(tap.rows_changed($$ update app.tickets set status = 'resolved' $$), 0::bigint,
  'a revoked session changes nothing');
select tap.as_anon();
select is(tap.violates($$ update app.tickets set status = 'resolved' $$), '42501', 'anon cannot update tickets');

-- A ticket cannot be filed with a foreign assignee either (as the table owner) -------
reset role;
select is(tap.violates($$ insert into app.tickets (organization_id, number, subject, requester_name, requester_email, assignee_id)
  values ('a0a00000-0000-0000-0000-000000000001', 9, 'Odd', 'Pat', 'pat@example.test', 'c0000000-0000-0000-0000-00000000000c') $$),
  'tickets_assignee_member', 'whoever writes a ticket, the assignee has to be a colleague');

-- Someone who leaves ---------------------------------------------------------------
update app.tickets set assignee_id = 'f0000000-0000-0000-0000-00000000000f' where id = 'a7000000-0000-0000-0000-000000000001';
update app.tickets set assignee_id = 'b0000000-0000-0000-0000-00000000000b' where id = 'a7000000-0000-0000-0000-000000000002';
update app.tickets set assignee_id = 'c0000000-0000-0000-0000-00000000000c' where id = 'b7000000-0000-0000-0000-000000000001';
insert into app.messages (ticket_id, organization_id, author_type, author_id, author_name, body)
values ('a7000000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 'agent', 'f0000000-0000-0000-0000-00000000000f', 'Fay', 'Fay was here');
update app.tickets set updated_at = now() - interval '1 hour' where id = 'a7000000-0000-0000-0000-000000000001';

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select private.remove_member('f0000000-0000-0000-0000-00000000000f');
reset role;
select is((select assignee_id from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), null,
  'removing a member unassigns their tickets');
select is((select assignee_id from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'),
  'b0000000-0000-0000-0000-00000000000b'::uuid, '... and only theirs');
select is((select updated_at from app.tickets where id = 'a7000000-0000-0000-0000-000000000001'), now(),
  '... which puts them back at the top of the list');
select results_eq($$ select author_id, author_name from app.messages where body = 'Fay was here' $$,
  $$ values ('f0000000-0000-0000-0000-00000000000f'::uuid, 'Fay'::text) $$,
  'their messages stay under their name');

delete from auth.users where id = 'b0000000-0000-0000-0000-00000000000b';
select is((select assignee_id from app.tickets where id = 'a7000000-0000-0000-0000-000000000002'), null,
  'deleting an account unassigns its tickets too');
select is((select assignee_id from app.tickets where id = 'b7000000-0000-0000-0000-000000000001'),
  'c0000000-0000-0000-0000-00000000000c'::uuid, '... without touching another company''s');
delete from app.organizations where id = 'b0b00000-0000-0000-0000-000000000002';
select is((select count(*) from app.tickets where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  'a company can still be deleted while its tickets are assigned');

-- Grants -------------------------------------------------------------------------
select is(
  (select count(*) from unnest(array['check_ticket_assignee()', 'touch_ticket_on_change()', 'unassign_departing_member()']) f
   where has_function_privilege('authenticated', 'private.' || f, 'execute')
      or has_function_privilege('anon', 'private.' || f, 'execute')
      or has_function_privilege('app_server', 'private.' || f, 'execute')),
  0::bigint, 'nobody calls the ticket triggers directly');

select * from finish();
rollback;
