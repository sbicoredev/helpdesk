-- Who may change the list of sites that can frame a company's form: its owner
-- and its admins, and no other column of the company. See
-- docs/architecture/database-security.md.

grant update (allowed_origins) on app.organizations to authenticated;

-- An agent, or a dead session whose company and role are null, matches no row.
create policy organizations_update on app.organizations for update to authenticated
  using (id = (select private.current_org_id())
    and (select private.current_org_role()) in ('owner', 'admin'))
  with check (id = (select private.current_org_id())
    and (select private.current_org_role()) in ('owner', 'admin'));

-- The proxy asks before it serves /embed/<slug>, with no session. The answer is
-- what that page's response header shows anyone anyway. Null for an address
-- nobody has.
create function private.get_frame_origins(p_slug text)
returns text[]
language sql stable security definer set search_path = '' as $$
  select o.allowed_origins from app.organizations o where o.slug = p_slug
$$;

revoke all on function private.get_frame_origins(text) from public;
grant execute on function private.get_frame_origins(text) to app_server;
