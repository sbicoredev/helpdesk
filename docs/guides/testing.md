# Testing

Three layers: fast unit tests with Vitest, database tests with pgTAP, and browser
end-to-end tests with Playwright.

```bash
pnpm test              # Vitest, single run
pnpm test:watch        # Vitest, watch mode
pnpm test:coverage     # Vitest with a v8 coverage report (text, lcov, html)
pnpm db:test           # pgTAP against the local Supabase database
pnpm test:e2e          # Playwright
```

## Unit tests (Vitest)

Configuration: `vitest.config.mts`.

- Environment `jsdom`, globals enabled, setup file `vitest.setup.ts` (registers
  the `@testing-library/jest-dom` matchers and runs Testing Library `cleanup`
  after each test).
- Test files sit next to the code: `*.test.ts` or `*.test.tsx`.
- Path aliases mirror `tsconfig.json`. **If you add an alias to one, add it to
  the other.** Vitest does not read tsconfig paths.
- `server-only` is aliased to `vitest.server-only.ts`, so server modules can be
  imported in tests.
- Placeholder environment: `SKIP_ENV_VALIDATION=1`, `NEXT_PUBLIC_APP_URL` and
  `NEXT_PUBLIC_APP_NAME`. Validation is skipped, so schema defaults do not apply.
  Pass the values a test needs explicitly.
- `e2e/` is excluded, because Playwright specs would otherwise match Vitest's
  default `*.spec.ts` glob.
- Coverage includes `src/**/*.{ts,tsx}` and excludes type declarations, the
  shadcn primitives (`src/shared/components/ui`), `src/shared/env`, `src/proxy.ts`
  and `src/instrumentation.ts`.

### What is tested today

| Area                   | Files                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation schemas     | `src/features/auth/schemas.test.ts`, `src/features/notification/schemas.test.ts`, `src/features/settings/schemas/profile-schema.test.ts`, `src/shared/lib/validators/common.test.ts`                                                                                                                                                                                                                                                    |
| Rate limiting          | `src/server/rate-limit/check.test.ts` (fail mode, timeout), `request-kind.test.ts` (classifier only; see [router prefetches](../architecture/rate-limiting.md))                                                                                                                                                                                                                                                                         |
| Client IP resolution   | `src/server/resolve-client-ip.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                  |
| Database TLS           | `src/server/db/ssl.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                             |
| Avatar type detection  | `src/server/storage/image-type.test.ts` (magic bytes, SVG rejected)                                                                                                                                                                                                                                                                                                                                                                     |
| Supabase configuration | `src/shared/lib/supabase-config.test.ts` (`app` and `private` not exposed, code settings, timebox equals the database limit)                                                                                                                                                                                                                                                                                                            |
| Outgoing mail          | `src/features/email/**/*.test.ts` (provider requests, error text without addresses, templates, delivery loop)                                                                                                                                                                                                                                                                                                                           |
| Scheduled job          | `src/server/job-auth.test.ts` (header parsing, no secret configured), `src/app/api/jobs/scheduled/route.test.ts` (401 without doing any work, 200 with all four counts, a failure of any job still runs the others and answers 500), `src/features/response-targets/server/notify-missed-targets.test.ts`, `src/features/presence/server/delete-stale-viewers.test.ts`, `src/features/attachments/server/remove-unused-uploads.test.ts` |
| Presence               | `src/features/presence/**/*.test.ts(x)` (the viewer summary, the request the page sends and the answers it rejects, the notice: replying, reading, failed poll, nothing shown for stale data; the refresh only when a poll is later than the page), the composer's reports of a reply in progress, and `src/features/tickets/components/ticket-list-refresh.test.tsx` (every 30 seconds, never while hidden)                            |
| Attachments            | `src/features/attachments` (type and size from the bytes, names, the picker and list, queued files, giving up a file Storage refused, the cleanup job), `src/features/portal/server/file-service.test.ts` and `send-first-files.test.ts` (a customer's files), `src/app/api/attachments/[id]/route.test.ts` (who is served, response headers)                                                                                           |
| Ticket workflow        | `src/features/tickets/**/*.test.ts(x)` (the message and update schemas, error messages, the service, the composer: what a reply and a note send, the note mode, a refusal keeps the text; the properties selectors: what each change sends, `null` for Unassigned; the filter parsing and addresses, and the filter bar: current options, one filter changes and the other is kept)                                                     |
| Open-redirect defence  | `src/shared/utils/safe-redirect.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                |
| Utilities              | `debounce`, `throttle`, `string` tests                                                                                                                                                                                                                                                                                                                                                                                                  |
| Metadata routes        | `src/app/metadata-routes.test.ts` (sitemap, robots, manifest)                                                                                                                                                                                                                                                                                                                                                                           |

### Patterns

**Schemas.** Test valid input, each rule's failure message, and the absence of
fields that must never be accepted (such as `userId` or `role`). See
`src/features/settings/schemas/profile-schema.test.ts`.

**Modules with side effects.** Mock collaborators with `vi.mock`, then import
the module under test dynamically so the mock applies:

```ts
const reportError = vi.fn();
vi.mock("~/lib/error-reporter", () => ({ reportError }));

const { checkRateLimit } = await import("./check");
```

**Pure logic first.** `resolve-client-ip.ts`, `request-kind.ts` and
`image-type.ts` have no Next.js or environment imports precisely so they can be
tested without mocks. Prefer extracting logic into pure functions.

**Not covered by unit tests.** Server Actions, services, repositories (they need
a database), the proxy and the limiters themselves (they need Redis). Cover
database behaviour with pgTAP and user flows with Playwright.

## Database tests (pgTAP)

`supabase/tests/database/*.test.sql`, run with `pnpm db:test`
(`supabase test db`) against the local stack. Each file is a transaction that
rolls back, and impersonates users with
`set_config('request.jwt.claims', ...)` and `set role authenticated`, the same
mechanism as `withRls`.

To act as `app_server`, a file must first run
`grant app_server to postgres with set true;`. Since PostgreSQL 16 the role that
creates another may administer it, but cannot `set role` to it without this
grant. pgTAP lives in `extensions`, so also grant `app_server` usage on that
schema and execute on its functions before asserting as that role.

| File                           | Covers                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `001_roles_and_grants`         | `app_server` attributes and lack of privileges, grants, column grants, `private` ACLs, RLS on every table                                                                                                                                                                                                                                                          |
| `002_profiles_rls`             | who reads which profile, own-row updates, writes to columns users may not touch                                                                                                                                                                                                                                                                                    |
| `004_sessions`                 | revoked, banned, timed-out and expired sessions, listing and revoking                                                                                                                                                                                                                                                                                              |
| `005_notifications`            | notification isolation, no insert for users                                                                                                                                                                                                                                                                                                                        |
| `006_storage_avatars`          | bucket settings and `storage.objects` policies                                                                                                                                                                                                                                                                                                                     |
| `007_auth_triggers`            | profile creation and mirroring, metadata never makes a membership, welcome failure tolerated                                                                                                                                                                                                                                                                       |
| `008_workspaces`               | creating and deleting a company, isolation of rows, profiles and pictures between companies                                                                                                                                                                                                                                                                        |
| `009_email_outbox`             | handing out mail, lease and backoff, the retry limit, the per-company and daily caps, who may call what                                                                                                                                                                                                                                                            |
| `010_scheduled_work`           | the schedule exists, the function is not callable by users, nothing is queued without both Vault secrets, the queued request is right                                                                                                                                                                                                                              |
| `011_team_invitations`         | who may invite and revoke, the open and per-address limits, what the invitee sees and may accept, mail of closed invitations is not sent                                                                                                                                                                                                                           |
| `012_team_members`             | who may change a role or remove a member, the owner and other companies are out of reach, a removed member keeps the account                                                                                                                                                                                                                                       |
| `013_tickets`                  | staff read their own company's tickets and messages only, nobody creates or deletes them and only three ticket columns can change, the table constraints, what is deleted with what                                                                                                                                                                                |
| `014_ticket_intake`            | who may call the intake functions, the lookup, numbering per company, trimmed and lower-cased storage, refusals leave no trace or gap                                                                                                                                                                                                                              |
| `015_ticket_links`             | the confirmation mail and its per-address limit, how links are issued and stored (hash only), what a link may read, expired and revoked links, isolation between companies                                                                                                                                                                                         |
| `016_ticket_list`              | the agent list reads only the company's tickets, newest activity first with a stable order for ties, pages share no ticket, and the plan uses the index with no sort                                                                                                                                                                                               |
| `017_ticket_replies`           | who may post and into which tickets, the author is always the caller, a reply sets the status and a note does not, refused messages change nothing, notes never reach the customer, latest activity                                                                                                                                                                |
| `018_ticket_assignment`        | the update grant covers three columns only, the policy keeps changes inside the company, an assignee must be a member of the same company, a change is activity and a no-op is not, a member who leaves or is deleted is unassigned                                                                                                                                |
| `019_ticket_reply_mail`        | a public reply queues one mail to the ticket's address and a note, a refused reply or the customer's own message queue none, the mail is handed out with its text and a link of its own                                                                                                                                                                            |
| `020_customer_replies`         | a reply needs a usable link and takes nothing else from the caller, the author is the requester and never a member, the ticket reopens, only the assignee is notified, refused replies change nothing                                                                                                                                                              |
| `021_ticket_link_controls`     | any member of the company revokes the links of its tickets and nobody else's, a revoked or expired link is recognised by company name only, a new link needs a link that no longer works and goes only to the ticket's own address, three an hour for each ticket, the mail is handed out with a link that works                                                   |
| `022_ticket_targets`           | every company has the four targets and reads only its own, a ticket copies the targets of its priority and keeps them when the company's change, pause and resume across pending, resolved and reopened, the first public reply, the functions the app calls                                                                                                       |
| `023_response_target_settings` | only the owner and admins change the two numbers of their own company's targets, agents, other companies and revoked sessions change nothing, the table's limits, a ticket filed after an edit uses it                                                                                                                                                             |
| `024_missed_targets`           | only app_server runs it, the assignee is told and a ticket nobody has goes to the owner and admins of its company only, tickets that are answered, resolved, waiting, fresh or in another company are not announced, each target is announced once however often it runs, a new priority can make a different target overdue, the links and the text               |
| `025_ticket_viewers`           | a member records only themselves, in their own company and on a ticket of it, and cannot set the time (the trigger stamps it), hand a row on or delete one, colleagues see each other's rows and other companies, dead sessions and anon see none, only app_server runs the cleanup and it keeps rows from the last minute, rows go with an account or a workspace |
| `026_ticket_search`            | words in a subject, a name, a message or a private note, a ticket number, the start of an address, phrases and exclusions, wildcards as plain characters, an empty query finds nothing, other companies, a stranger, a revoked session and anon find nothing, the generated columns and the indexes the queries read                                               |
| `027_attachments`              | the bucket is private with no policy, members read the files of their own company's messages only and nobody reads a pending upload, nobody writes the table                                                                                                                                                                                                       |
| `028_attachment_uploads`       | an agent reserves, gives up and sends only their own files, on tickets of their company; at most three wait and three go on a message, all or none                                                                                                                                                                                                                 |
| `029_customer_attachments`     | what a view link and an upload link may each do with a customer's files, including downloads, private notes, other tickets and dead links                                                                                                                                                                                                                          |
| `030_customer_first_files`     | the upload link a new ticket is answered with, a customer's reply with files, and that a refused call changes nothing                                                                                                                                                                                                                                              |
| `031_unused_uploads`           | what the cleanup may take and delete, that a claimed file cannot be attached, and that deleting a company returns every file path, pending ones included                                                                                                                                                                                                           |
| `032_allowed_origins`          | the owner and admins edit the sites that may frame their form and no other column, agents, other companies and revoked sessions change nothing, what an entry may hold, who may read a list by address                                                                                                                                                             |
| `033_abuse_limits`             | mail limits survive a deleted company, 3 companies a day per account, invitations are revoked with the right to invite, and no app role can touch the new tables                                                                                                                                                                                                   |

When a table, column grant or function changes, change the tests in the same
pull request. `001` fails when a table appears in `app` that it does not list.

**These tests have not run on Supabase's own stack.** The latest full run used
real pgTAP, real `supabase/auth` (v2.199.0) and `supabase/storage` (v1.112.28)
services and their migrations on a plain Postgres 16, with hand-made platform
roles and stand-ins for `vault`, `pg_net` and the gateway. Earlier runs used
hand-written stand-ins for the Auth and Storage schemas and for the pgTAP
functions, which hid two failures (see `024` and `025`). Run `pnpm db:test`
against the real local stack before trusting them. Policies on
`storage.objects` and triggers on `auth.users` in particular depend on how the
hosted project is set up; see
[Deployment](../operations/deployment.md#check-on-a-hosted-project).

Two things to know when adding tests: `auth.sessions.created_at` has no default,
so set it (a NULL reads as an expired session), and Storage refuses a direct
`delete` unless `storage.allow_delete_query` is set.

## End-to-end tests (Playwright)

Configuration: `playwright.config.ts`. Specs live in `e2e/`.

Prerequisites:

```bash
pnpm supabase:start     # Postgres, Auth, Storage, Mailpit
cp .env.example .env    # keys from `supabase start`; app_server password set (see Installation)
                        # plus the mail and job settings a production build needs (see README)
pnpm build              # the config starts `pnpm start`, which serves the build
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

Behaviour:

- Starts `pnpm start` and waits for `/api/health`. Outside CI it reuses a server
  already listening on the base URL (for example `pnpm dev`).
- Set `E2E_BASE_URL` to test an already running instance; no server is started.
- Chromium only by default (extra browsers are commented in the config).
- 50 s per-test timeout; files run in parallel; in CI two retries and one worker;
  trace on first retry; HTML report in `playwright-report/`.
- The helpers need `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `DIRECT_URL` from
  `.env` (they create users through the Auth admin API and their companies and
  memberships with SQL), and `MAILPIT_URL` (default `http://127.0.0.1:54324`) to read codes. `e2e/jobs.spec.ts` also reads `JOB_SECRET`.
- Keep rate limiting off (`RATE_LIMIT_ENABLED=false`) unless you run Redis.
- The specs create their own users and companies and never clean up, so they can
  be run again on the same database. Look rows up by something unique to the run.

### Existing specs

| Spec                           | Needs                                    | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e/smoke.spec.ts`            | app and database                         | health, anonymous redirect with the full `callback-url`, custom 404, security headers, sitemap and robots                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `e2e/auth.spec.ts`             | the real stack (Auth, mail)              | sign up, verify with the emailed code, httpOnly cookies, sign out, forgot and reset password, old password rejected                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `e2e/account.spec.ts`          | the real stack                           | profile rename, private avatar (other users and anonymous get 404, a disguised script is refused), password change ends other sessions, session revoke, email change with two codes, account deletion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `e2e/team.spec.ts`             | the real stack (mail)                    | invite by email, read the mail in Mailpit, sign up with that address, join from onboarding, see the team; revoke an invitation; an agent has no invitation form; the owner changes a role and removes a member, who lands on onboarding; an admin can only remove agents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `e2e/workspace.spec.ts`        | the real stack                           | sign up, land on onboarding, create a company and reach the dashboard; the address follows the name; a taken address is refused; sign out from onboarding; an owner cannot delete the account before the workspace, and the typed name is needed to delete it; other roles are not offered the button                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `e2e/tickets.spec.ts`          | app, database and Mailpit                | a customer sends a request and it is stored, the emailed link opens the thread without private notes and with the no-referrer, no-store and noindex headers, unknown and expired links are a 404, an unknown address is a 404, a request from the public page appears in the agent's list, the list is paged, a filled trap field stores nothing, 20 parallel submissions are numbered 1 to 20, an agent opens a ticket from the list and reads the conversation with its private note marked, another company's ticket and a malformed id show the 404 page, an agent replies and the status changes, a note is added and kept off the customer's page while the reply shows there, an agent assigns a ticket and changes its status and priority and the database and list show it, removing a member unassigns their tickets, the list filters by status and assignee with the dashboard counts agreeing, paging keeps the filters, the search box finds words, private notes, numbers and addresses of the company only and combines with the filters |
| `e2e/response-targets.spec.ts` | app and database                         | an owner changes a target and only tickets filed afterwards use it, a first reply due after the resolution is refused and nothing is stored, an admin can edit the targets and an agent is not shown them, the list shows a late ticket as missed, the overdue filter keeps only it and the due-soonest order puts it first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `e2e/presence.spec.ts`         | app and database                         | two agents in two browser contexts: the colleague shows up, then shows as replying, then as only viewing again; a colleague's reply appears without a reload and an unsent draft survives it; the ticket list picks up a new ticket on its own. The waits are long because the page polls every 10 seconds and the list every 30                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `e2e/attachments.spec.ts`      | app, database, Auth, Storage and Mailpit | files in both directions, download headers, 4 MB, a disguised file, other companies, the job, workspace deletion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `e2e/embed.spec.ts`            | app, database and Auth                   | the widget on a listed site (open, Escape, a sent request), an unlisted site is blocked, framing headers, who may list sites                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `e2e/public-pages.spec.ts`     | app and database                         | one main heading and landmark per public page; what the request form says when input or the connection fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

`e2e/attachments.spec.ts` needs the same stack. It covers files sent with a new
request and with replies from both sides, the download headers, a file of exactly
4 MB, a renamed HTML file, 404 across companies and for wrong links, the cleanup
job, and that deleting a workspace removes its files from Storage.

`e2e/helpers/mailpit.ts` exposes `getLatestMessageFor(email, subject)` (the whole
message) and `getLatestOtpFor(email, subject)`. It polls
Mailpit's API for the newest message with that subject and extracts the 6-digit
code from the HTML. It only works against Mailpit.
`e2e/helpers/users.ts` creates confirmed users directly (`createUser`), waits for
hydration (`open`) and signs in (`signIn`). `createUser` gives the user a company
of their own so they can reach the dashboard; pass `"agent"` to make them a member
of someone else's company, or `null` to leave them without one (they are sent to
`/onboarding`). `createTeammate` adds an admin or an agent to an existing user's
company. `signIn` expects `/dashboard` unless you pass another destination.
`e2e/helpers/database.ts` runs one statement as the database owner (`queryDb`), creates a company with nobody in it for the pages customers see (`createWorkspaceRow`) and looks up the public page address of a user's company (`workspaceSlugOf`).

### Writing an e2e test

- Use unique data (`uniqueEmail("tag")`).
- Create users with `createUser`; sign up through the UI only when sign-up is
  what you test.
- Prefer stable selectors (`input[name="email"]`, `data-slot`, roles) over text
  that may be reworded.
- Open pages with `open(page, url)`, which waits for the network to go idle:
  text typed before React hydrates is thrown away.
- Wait for state with `expect(...).toHaveURL` or visibility assertions rather
  than fixed sleeps.

## Continuous integration

CI runs typecheck, lint and unit tests in `quality`, then `database-and-e2e`:
the Supabase CLI stack, pgTAP and the whole Playwright suite. See
[CI/CD](../operations/ci-cd.md); that job has not been run yet.

## Before you push

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm db:test         # when you touched supabase/
```

Run `pnpm test:e2e` too when you touch auth, routing, the proxy or headers.
