-- Searching tickets: words in a subject, a requester's name or any message,
-- a ticket number, the start of an address; never another company's tickets;
-- nothing for an empty query, a dead session or a stranger; and the indexes
-- that keep it fast.
begin;
select plan(38);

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
-- The numbers of the tickets a search finds, in order, as text.
create function tap.found(company int, q text) returns text language sql as $$
  select coalesce(string_agg(t.number::text, ',' order by t.number), '')
  from private.search_tickets(q) s join app.tickets t on t.id = s.ticket_id
  where t.organization_id = case company
    when 1 then 'a0a00000-0000-0000-0000-000000000001'::uuid
    else 'b0b00000-0000-0000-0000-000000000002'::uuid end $$;
create function tap.plan_of(stmt text) returns text language plpgsql as $$
declare line text; plan text := '';
begin
  for line in execute 'explain ' || stmt loop
    plan := plan || line || E'\n';
  end loop;
  return plan;
end $$;
grant execute on function tap.as_user(uuid, uuid), tap.as_anon(), tap.found(int, text), tap.plan_of(text) to public;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.test', now(), '{"name":"Alice"}'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.test',   now(), '{"name":"Bob"}'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.test',  now(), '{"name":"Dave"}');
insert into auth.sessions (id, user_id, created_at) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', now()),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', now()),
  ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', now());
insert into app.organizations (id, name, slug) values
  ('a0a00000-0000-0000-0000-000000000001', 'Acme Support', 'acme'),
  ('b0b00000-0000-0000-0000-000000000002', 'Beta Desk', 'beta');
insert into app.memberships (user_id, organization_id, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0a00000-0000-0000-0000-000000000001', 'owner'),
  ('b0000000-0000-0000-0000-00000000000b', 'b0b00000-0000-0000-0000-000000000002', 'owner');
-- Dave has an active session and no company.

insert into app.tickets (id, organization_id, number, subject, requester_name, requester_email) values
  ('a0100000-0000-0000-0000-000000000001', 'a0a00000-0000-0000-0000-000000000001', 1, 'Refund for broken lamp', 'Pat Jones', 'pat@example.test'),
  ('a0100000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 2, 'Login page error', 'Quinn', 'quinn@example.test'),
  ('a0100000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 3, 'Shipping delay', 'Rae Zhang', 'rae.zhang@example.test'),
  ('a0100000-0000-0000-0000-000000000004', 'a0a00000-0000-0000-0000-000000000001', 4, 'Account is 100% broken', 'Sam', 'pats@example.test'),
  ('b0100000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 1, 'Refund for broken lamp', 'Zed', 'zed@beta.test'),
  ('b0100000-0000-0000-0000-000000000002', 'b0b00000-0000-0000-0000-000000000002', 2, 'Quarterly figures', 'Zoe', 'zoe@beta.test');
insert into app.messages (ticket_id, organization_id, author_type, author_name, body, is_internal) values
  ('a0100000-0000-0000-0000-000000000002', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Quinn', 'The checkout button shows a teapot icon', false),
  ('a0100000-0000-0000-0000-000000000003', 'a0a00000-0000-0000-0000-000000000001', 'customer', 'Rae Zhang', 'Where is my parcel?', false),
  ('b0100000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Zed', 'Stripes of a confidential zebra', false),
  ('b0100000-0000-0000-0000-000000000002', 'b0b00000-0000-0000-0000-000000000002', 'customer', 'Zoe', 'See the teapot report', false);
-- Agent lines are written the way the server writes them, so the private note
-- is a real private note.
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');
select private.post_message('a0100000-0000-0000-0000-000000000003', 'Courier lost it, ask Hermes', true, null);
select private.post_message('a0100000-0000-0000-0000-000000000001', 'We will reimburse you today', false, null);
reset role;

-- What is indexed -------------------------------------------------------------
select is(
  (select array_agg(c.relname::text || '.' || a.attname::text order by c.relname) from pg_attribute a
   join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and a.attname = 'search_vector' and a.attgenerated = 's'),
  array['messages.search_vector', 'tickets.search_vector'],
  'each search vector is generated from the row, so it cannot go stale or be written');
select is(
  (select array_agg(indexname::text order by indexname) from pg_indexes
   where schemaname = 'app' and indexdef like '%USING gin (search_vector)'),
  array['messages_search_vector_idx', 'tickets_search_vector_idx'],
  'both are covered by a GIN index');

-- Words -----------------------------------------------------------------------
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001');

select is(tap.found(1, 'lamp'), '1', 'a word in the subject finds the ticket');
select is(tap.found(1, 'LAMP'), '1', '... whatever its case');
select is(tap.found(1, 'zhang'), '3', 'a word in the requester''s name finds the ticket');
select is(tap.found(1, 'teapot'), '2', 'a word in a customer''s message finds the ticket');
select is(tap.found(1, 'reimburse'), '1', '... or in an agent''s reply');
select is(tap.found(1, 'hermes'), '3', '... or in a private note, which staff may search');
select is(tap.found(1, 'broken'), '1,4', 'several tickets can match');
select is(tap.found(1, 'broken lamp'), '1', 'every word must match');
select is(tap.found(1, '"broken lamp"'), '1', 'a quoted phrase matches as a phrase');
select is(tap.found(1, 'broken -lamp'), '4', 'a minus excludes a word');
select is(tap.found(1, 'lamp or teapot'), '1,2', 'or matches either word');
select is(tap.found(1, 'refund or lamp'), '1', 'a ticket that matches twice is found once');
select is(tap.found(1, 'nonexistent'), '', 'a word nobody wrote finds nothing');
select is(tap.found(1, '"'' & | ! ( ) <-> :*'), '', 'punctuation is text to search for, never a syntax error');

-- Numbers and addresses ---------------------------------------------------------
select is(tap.found(1, '3'), '3', 'a number finds the ticket with that number');
select is(tap.found(1, '#3'), '3', '... also written with a hash');
select is(tap.found(1, 'pat@exa'), '1', 'the start of an address finds the ticket');
select is(tap.found(1, 'PAT@Exa'), '1', '... whatever its case');
select is(tap.found(1, 'pat'), '1,4', '... of every address that begins so');
select is(tap.found(1, 'pat_@example.test'), '', 'an underscore is not a wildcard (it would match pats@example.test)');
select is(tap.found(1, '%'), '', 'nor is a percent sign');
select is(tap.found(1, 'xample.test'), '', 'an address is matched from its start, not from the middle');

-- Nothing for nothing ---------------------------------------------------------
select is((select count(*) from private.search_tickets('')), 0::bigint, 'an empty query finds nothing, not everything');
select is((select count(*) from private.search_tickets(' ')), 0::bigint, '... nor does a blank one');
select is((select count(*) from private.search_tickets(null)), 0::bigint, '... nor a null one');

-- Other companies -------------------------------------------------------------
select is(tap.found(2, 'refund'), '', 'another company''s ticket with the same words is not found');
select is(tap.found(2, 'zebra') || tap.found(2, 'zed@') || tap.found(2, '2') || tap.found(2, 'quarterly'), '',
  'nor by its message, its address, its number or its subject');
select is(tap.found(1, 'refund'), '1', 'the company''s own ticket is');

select tap.as_user('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001');
select is(tap.found(2, 'zebra'), '1', 'the other company finds its own');
select is(tap.found(1, 'refund') || tap.found(1, 'teapot') || tap.found(1, 'pat'), '',
  'and none of the first company''s');

-- A session that cannot search -------------------------------------------------
select tap.as_user('d0000000-0000-0000-0000-00000000000d', 'd1000000-0000-0000-0000-000000000001');
select is((select count(*) from private.search_tickets('refund')), 0::bigint, 'someone without a company finds nothing');
select tap.as_user('a0000000-0000-0000-0000-00000000000a', 'a1999999-0000-0000-0000-000000000001');
select is((select count(*) from private.search_tickets('refund')), 0::bigint, 'a revoked session finds nothing');
select tap.as_anon();
select throws_ok($$ select * from private.search_tickets('refund') $$, '42501', null,
  'anon may not search');
reset role;

-- The plan -------------------------------------------------------------------
-- Enough rows that an index is worth using. The function reads these tables as
-- their owner, so these are the plans of its three queries run the same way.
insert into app.tickets (organization_id, number, subject, requester_name, requester_email)
select 'a0a00000-0000-0000-0000-000000000001', 100 + i, 'Subject ' || i, 'Name ' || (i % 50), 'user' || i || '@example.test'
from generate_series(1, 20000) i;
-- No trigger has anything to do with these lines, and each would otherwise
-- move its ticket up the list one row at a time.
set local session_replication_role = replica;
insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
select t.id, t.organization_id, 'customer', 'Name', 'Message about topic ' || (t.number % 40)
from app.tickets t where t.number > 100;
reset session_replication_role;
-- Rows inserted a moment ago sit in the index's pending list, which the
-- planner prices in; autovacuum would have merged them by now.
select gin_clean_pending_list('app.tickets_search_vector_idx'), gin_clean_pending_list('app.messages_search_vector_idx');
analyze app.tickets;
analyze app.messages;

select matches(
  tap.plan_of($$ select t.id from app.tickets t where t.organization_id = 'a0a00000-0000-0000-0000-000000000001'
                 and t.search_vector @@ websearch_to_tsquery('simple', 'zhang') $$),
  'tickets_search_vector_idx', 'ticket words are read from their GIN index');
select matches(
  tap.plan_of($$ select m.ticket_id from app.messages m where m.organization_id = 'a0a00000-0000-0000-0000-000000000001'
                 and m.search_vector @@ websearch_to_tsquery('simple', 'teapot') $$),
  'messages_search_vector_idx', 'message words are read from their GIN index');
select matches(
  tap.plan_of($$ select t.id from app.tickets t where t.organization_id = 'a0a00000-0000-0000-0000-000000000001'
                 and t.requester_email like 'pat@exa%' $$),
  'tickets_organization_id_requester_email_idx', 'an address prefix is read from its index');

select * from finish();
rollback;
