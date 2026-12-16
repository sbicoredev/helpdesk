-- Tickets and their conversations. Staff read their own company's tickets and
-- nothing else; nobody writes these tables directly (customers have no account,
-- so there is no one to give a write policy to). Rows are created by functions
-- the server runs. See docs/architecture/database-security.md.

alter table app.tickets enable row level security;
alter table app.messages enable row level security;

grant select on app.tickets, app.messages to authenticated;

-- current_org_id() is null for a revoked, expired or banned session, so both
-- policies fail closed together with everything else built on it.
create policy tickets_select on app.tickets for select to authenticated
  using (organization_id = (select private.current_org_id()));
create policy messages_select on app.messages for select to authenticated
  using (organization_id = (select private.current_org_id()));
