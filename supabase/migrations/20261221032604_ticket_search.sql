-- How staff search tickets. The search runs inside a function instead of as a
-- query on the tables because Row Level Security and full text search do not
-- mix well: the text search match operator (@@) is not "leakproof", so for a
-- query under RLS Postgres will not let it drive an index and reads every row
-- of the table instead. The function finds the caller's company itself, reads
-- only that company's rows, and so needs no policy to do it. It has no
-- parameter for the company, so nobody can search another company's tickets.
-- See docs/architecture/database-security.md.

-- A ticket is found by:
--   - words in its subject or the requester's name, or in any of its messages,
--     private notes included (only staff search);
--   - its number, when the query is a number, written 42 or #42;
--   - the start of the requester's email address.
-- Words are read as a web search would: "quoted phrase", -excluded, or. The
-- parser accepts any text, so a query cannot make it fail.
--
-- Each way is its own query so that each uses its own index; a single `or`
-- across the two tables would read every ticket. `union` removes a ticket that
-- matches in several ways.
create function private.search_tickets(p_query text)
returns table (ticket_id uuid)
language plpgsql stable security definer set search_path = '' rows 100 as $$
declare
  org_id uuid := private.current_org_id();
  -- The app cuts queries at 100 characters too; this only keeps a call made
  -- any other way from parsing a huge text.
  search text := left(btrim(coalesce(p_query, '')), 100);
  words tsquery := websearch_to_tsquery('simple', search);
  ticket_number integer := case when search ~ '^#?[0-9]{1,9}$' then ltrim(search, '#')::integer end;
  -- Addresses are stored in lower case. \, % and _ would be wildcards in like.
  email_prefix text := replace(replace(replace(lower(search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  -- Without a company, or without anything to look for, there is nothing to
  -- find. An empty query must not reach the prefix match below, which would
  -- match every address.
  if org_id is null or search = '' then
    return;
  end if;

  return query
    select t.id from app.tickets t
    where t.organization_id = org_id and t.search_vector @@ words
    union
    select m.ticket_id from app.messages m
    where m.organization_id = org_id and m.search_vector @@ words
    union
    select t.id from app.tickets t
    where t.organization_id = org_id and t.requester_email like email_prefix
    union
    select t.id from app.tickets t
    where t.organization_id = org_id and t.number = ticket_number;
end $$;

revoke all on function private.search_tickets(text) from public;
grant execute on function private.search_tickets(text) to authenticated;
