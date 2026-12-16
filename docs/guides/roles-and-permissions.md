# Roles and permissions

A person signs in with an account, and a staff account belongs to exactly one
company. The company and the person's role in it live in two tables:

- `app.organizations`: one row per company.
- `app.memberships`: one row per user (`user_id` is the primary key, which is what
  limits a user to one company), with a `role` of `owner`, `admin` or `agent`. A
  partial unique index allows one owner per company.

The role is stored there and nowhere else: never in `user_metadata`, which users
can write themselves. Nobody writes these tables directly: `private` functions
create and delete a company, add a member who accepts an invitation, change a
role and remove a member, and each checks the caller itself. See
[Database security](../architecture/database-security.md#companies).

**Enforcement is in the database.** RLS policies and the `private` functions
decide; the TypeScript guards and the sidebar are convenience on top. See
[Database security](../architecture/database-security.md) for how the checks are
layered.

## Who is calling

| Need                                  | Do this                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| Page for a member of a company        | `const { claims, membership } = await requireMembership();` (`~/server/auth/guards`) |
| Page for any signed-in user           | `const { user, claims } = await requireSession();`                                   |
| Action for signed-in users            | `rateLimitedAuthenticatedAction`                                                     |
| Action inside a company               | `memberAction`: `ctx.organizationId` and `ctx.role` come from the database           |
| In SQL: the caller's company and role | `private.current_org_id()` and `private.current_org_role()`                          |

`requireMembership()` sends a signed-in user who has no company to `/onboarding`.
`membership` carries `organizationId`, `organizationName`, `organizationSlug` and
`role`. These come from the database, never from an action's input.

Call the page guard in every page, not only in the layout: a layout does not
render again when someone navigates between pages inside it. Always enforce on
the server, and let the database refuse as well.

Both SQL functions return null for a revoked, expired or banned session, so a
policy built on them fails closed together with
`private.current_session_is_active()`.

## Scoping a new table to a company

Give the table an `organization_id` column, enable RLS, and write the policy with
the helper (the `select` wrapper lets Postgres evaluate it once per statement):

```sql
create policy bookmarks_select on app.bookmarks for select to authenticated
  using (organization_id = (select private.current_org_id()));
```

Write policies for what each role may do with `private.current_org_role()`.
Anything a customer or another unauthenticated caller does goes through a
`private` function granted to `app_server`, never through a table grant.

Keep taking the company and the role from the session or the database, never from
an action's input: `memberAction` puts them in `ctx` for you. It checks that the
caller belongs to a company, not what their role allows. The `private` function
an action calls must check the role; `deleteWorkspaceAction` also checks
`ctx.role` first, while the team actions leave it to the database.

## Testing access rules

- pgTAP is the main tool: `008_workspaces.test.sql` uses two companies to prove
  neither can read or change the other's rows or profiles, that a second
  membership is rejected and that only the owner can delete a company. Run
  `pnpm db:test`.
- Unit test pure helpers such as schemas.
- `e2e/workspace.spec.ts` checks that a user without a company is sent to
  onboarding and that creating one opens the dashboard.
