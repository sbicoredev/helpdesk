-- Who may change a company's response targets: its owner and its admins, and
-- only the two numbers. Which priority a row is for and which company it
-- belongs to stay as they were created. Agents can read the targets (see
-- 20261217082214_response_targets_security.sql) but not change them. See
-- docs/architecture/database-security.md.

grant update (first_response_minutes, resolution_minutes) on app.response_targets to authenticated;

-- An agent, or a dead session whose company and role are null, matches no row,
-- so an update by either changes nothing and reports nothing. The check repeats
-- the filter so a row cannot be edited into another company.
create policy response_targets_update on app.response_targets for update to authenticated
  using (organization_id = (select private.current_org_id())
    and (select private.current_org_role()) in ('owner', 'admin'))
  with check (organization_id = (select private.current_org_id())
    and (select private.current_org_role()) in ('owner', 'admin'));
