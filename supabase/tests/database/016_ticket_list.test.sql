-- The agent's ticket list: only the caller's company, newest activity first
-- with a stable order for ties, paging without gaps or repeats, and a plan that
-- reads the index instead of sorting the table.
begin;
select plan(8);

create schema tap;
grant usage on schema tap to public;
create function tap.as_user(uid uuid, sid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tap.plan_of(stmt text) returns text language plpgsql as $$
declare line text; plan text := '';
begin
  for line in execute 'explain ' || stmt loop
    plan := plan || line || E'\n';
  end loop;
  return plan;
end $$;
grant execute on function tap.as_user(uuid, uuid), tap.plan_of(text) to public;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner');

-- Acme: 2000 tickets, the first 1990 one minute apart and the last 10 sharing a
-- single time. Beta: 5 tickets, all newer than any of Acme's.
insert into app.tickets (organization_id, number, subject, requester_name, requester_email, updated_at)
select 'a0a00000-0000-0000-0000-000000000001', i, 'Subject ' || i, 'Pat', 'pat' || i || '@example.test',
  case when i <= 1990 then now() - make_interval(mins => 5000 - i) else now() - interval '1 minute' end
from generate_series(1, 2000) i;
insert into app.tickets (organization_id, number, subject, requester_name, requester_email, updated_at)
select 'b0b00000-0000-0000-0000-000000000002', i, 'Beta ' || i, 'Rae', 'rae' || i || '@example.test', now() + interval '1 day'
from generate_series(1, 5) i;
analyze app.tickets;

select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');

select is((select count(*) from app.tickets where organization_id = 'b0b00000-0000-0000-0000-000000000002'), 0::bigint,
  'the list of one company never contains another company''s tickets');

select results_eq(
  $$ select id from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
     order by updated_at desc, id desc limit 10 $$,
  $$ select id from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001' and number > 1990
     order by id desc $$,
  'the ten tickets that share the newest time come first, in descending id order');
select results_eq(
  $$ select number from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
     order by updated_at desc, id desc limit 2 offset 10 $$,
  $$ values (1990), (1989) $$,
  '... followed by the older tickets, newest first');

-- Paging: three pages of 26 rows read one after another, with an offset as the
-- page does, cover 78 distinct tickets.
select is(
  (select count(distinct id) from (
     (select id from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001' order by updated_at desc, id desc limit 26 offset 0)
     union all
     (select id from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001' order by updated_at desc, id desc limit 26 offset 26)
     union all
     (select id from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001' order by updated_at desc, id desc limit 26 offset 52)) p),
  78::bigint, 'successive pages share no ticket');
select is(
  (select count(*) from (select 1 from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
    order by updated_at desc, id desc limit 26 offset 1990) t),
  10::bigint, 'the last page holds what is left');

-- The plan --------------------------------------------------------------------
select matches(
  tap.plan_of($$ select id, number from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
                 order by updated_at desc, id desc limit 26 offset 0 $$),
  'tickets_organization_id_updated_at_idx',
  'the list reads the company and activity index');
select doesnt_match(
  tap.plan_of($$ select id, number from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
                 order by updated_at desc, id desc limit 26 offset 0 $$),
  'Sort', '... and does not sort the company''s tickets');
select doesnt_match(
  tap.plan_of($$ select id, number from app.tickets where organization_id = 'a0a00000-0000-0000-0000-000000000001'
                 order by updated_at desc, id desc limit 26 offset 0 $$),
  'Seq Scan', '... or scan the whole table');

select * from finish();
rollback;
