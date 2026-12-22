# Helpdesk

A multi-company helpdesk. Each company gets its own workspace, customers write in
through a form without creating an account, and the team answers by ticket.
Companies share one database, and Postgres row level security (RLS) keeps their
data apart.

There is no public demo yet, and the app has not been run on a hosted Supabase
project. [Run it locally](#run-it-locally), and see
[what has been verified](#what-has-been-verified).

![The ticket list, with response targets, filters and search](docs/images/ticket-list.png)

| A ticket, with a private note                                        | The public request form                                  |
| -------------------------------------------------------------------- | -------------------------------------------------------- |
| ![A ticket conversation with a private note](docs/images/ticket.png) | ![The public request form](docs/images/request-form.png) |

| The customer's private link                                                          | The widget on a company's own site                                                     |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| ![The customer view of a ticket, with a reply form](docs/images/customer-ticket.png) | ![The request form opened by the widget on a sample shop page](docs/images/widget.png) |

| Dashboard                                                                                          | Team and invitations                                                            |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![The dashboard with queue counts, ticket lists and target performance](docs/images/dashboard.png) | ![The team page with the invitation form and two members](docs/images/team.png) |

## What it does

- Sign up, create a company and invite admins and agents by email.
- Take requests from a hosted page (`/support/<company>`) or a widget on the
  company's own site, limited to the sites it lists.
- Email each customer a private link to their ticket, valid for 30 days and
  revocable, where they read and reply.
- Reply, add private notes, set status, priority and assignee, filter and search.
- Track first-reply and resolution targets per priority, counted round the clock.
  The resolution clock stops while a ticket waits on the customer.
- See on the dashboard which tickets need attention, which are yours, what
  changed last and how often targets were met.
- Warn an agent when a colleague is replying to the same ticket.
- Attach PNG, JPEG, WebP or PDF files, up to 3 per message and 4 MB each.

Not included: incoming email, billing, a knowledge base, live chat, business-hours
calendars, virus scanning, a public API, or membership of more than one company.

## Architecture

```mermaid
flowchart TB
  staff[Staff browser]
  customer[Customer browser<br/>or embedded widget]
  server[Next.js server]

  subgraph supabase[Supabase]
    cron[pg_cron and pg_net]
    db[(Postgres)]
    auth[Auth]
    storage[(Storage)]
  end

  redis[(Upstash Redis)]
  brevo[Brevo]

  staff --> server
  customer --> server
  cron -->|runs jobs every minute| server
  server -->|RLS or granted functions| db
  server --> auth
  server --> storage
  server -->|rate limits| redis
  server -->|queued mail| brevo
  auth -->|account emails| brevo
```

- **The browser only talks to the Next.js server.** There is no browser Supabase
  client, no Supabase key reaches it, and the session lives in httpOnly cookies.
- **The database is the authority.** The app logs in as `app_server`, a role with
  no table privileges. For a signed-in user it switches to `authenticated`, so
  every policy applies. Without a user it can only call the functions it has been
  granted.
- **Mail is queued with the change that causes it.** An outbox row is written in
  the same transaction, sent after the response and retried by the minute job.

More: [architecture overview](docs/architecture/overview.md),
[database security](docs/architecture/database-security.md),
[threat model](docs/operations/security.md#threat-model).

## Decisions and trade-offs

| Choice                                                     | Why                                                                    | What it costs, or what was passed over                                                                                                                                                |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared tables with `organization_id`, enforced by RLS      | One schema to migrate, and isolation can be tested directly            | A schema or database per company would separate them more strongly. The app server is trusted: RLS guards against mistaken queries, not a compromised server                          |
| Anonymous writes through `SECURITY DEFINER` functions      | Each public operation is explicit, narrow and testable                 | More SQL to maintain than using the secret key for data, which would bypass RLS altogether                                                                                            |
| Expiring ticket links for customers, stored only as hashes | No password or second sign-in system to run                            | Whoever holds a working link can act as the customer                                                                                                                                  |
| Invitations matched to the invitee's verified email        | There is no invitation token to store or leak                          | The invitee has to sign up with that exact address                                                                                                                                    |
| Outbox table for outgoing mail                             | A provider outage delays mail instead of losing it                     | Delivery is at least once, so a crash can repeat a message                                                                                                                            |
| `pg_cron` calling a route every minute                     | Vercel Hobby cron runs once a day                                      | The job secret sits briefly in a queue that database login roles can read ([details](docs/operations/security.md#the-job-secret-passes-through-a-queue-that-database-roles-can-read)) |
| Polling for presence and fresh data                        | No socket server, and the browser stays off Supabase                   | Updates lag by seconds and every poll spends Redis commands                                                                                                                           |
| Response-time arithmetic in a database trigger             | Agent changes and customer replies both pass through it                | Logic in SQL, covered by pgTAP rather than unit tests                                                                                                                                 |
| Postgres full-text search                                  | No extra service to run or keep in sync                                | Matches words as written: no stemming or typo tolerance                                                                                                                               |
| Uploads through the server, one file per request           | The database authorizes every file, and the browser stays off Supabase | Files are capped by the 4.5 MB request limit, where signed direct uploads would not be                                                                                                |

One detail behind the search: under RLS, Postgres will not use an index for a
text-search operator that is not leakproof, so search runs in a function that
filters on the caller's company itself. On local Postgres 16, with 50,003
messages in the searched company, the list query took 4 to 15 ms (median of 7
runs).

## At 100 times the traffic

None of this has been load tested. This is what the design and the free tiers
suggest would give way, roughly in order.

1. **Polling.** By calculation, one ticket tab visible for a working month uses
   about 270,000 Redis commands, over half the free allowance
   ([the arithmetic](docs/architecture/presence.md#what-it-costs-on-the-free-redis)).
   I would move to a paid Redis, then replace presence polling with a push
   channel.
2. **Mail.** The app stops at 200 messages in 24 hours to stay inside the
   provider's quota. A paid plan and a verified domain come first. The job also
   claims only 20 messages a run, so delivery would move to a queue with its own
   worker.
3. **Scheduled work.** Mail, missed targets and cleanup share one request a
   minute. They would become separate jobs outside the web function.
4. **Ticket lists.** Offset paging and counting the queue on each dashboard load
   get slower as tickets accumulate. Keyset paging and maintained counters fix
   both.
5. **Search.** Common words cost more as matches grow. I would measure again at
   realistic volume before reaching for a separate search engine.

## Free-tier limits

The intended hosting costs nothing. Figures checked in December 2026; providers
change them.

| Service                                                          | Limits that matter here                                                                                  |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby)              | Non-commercial use only, 4.5 MB request bodies                                                           |
| [Supabase Free](https://supabase.com/pricing)                    | 500 MB database, 1 GB files, 5 GB egress; paused after a week of inactivity                              |
| [Upstash Free](https://upstash.com/pricing/redis)                | 500,000 commands a month, shared by all rate limits                                                      |
| [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669) | 300 emails a day, shared by sign-up codes and app mail. Without a verified domain, mail may land in spam |

Setting it up: [deployment](docs/operations/deployment.md#hosting-on-vercel-supabase-and-brevo).

## Stack

Next.js 16 and TypeScript, Supabase (Auth, Postgres, Storage), Drizzle, Upstash
Redis, Tailwind CSS 4 with shadcn/ui, TanStack Query, Zod. Biome, Vitest,
Playwright and pgTAP for checks.

## Run it locally

You need Node 26.15 or newer, pnpm 12.29 or newer, and Docker.

```bash
pnpm install
pnpm supabase:start         # Postgres, Auth, Storage, Mailpit; prints two keys
cp .env.example .env
```

Put the publishable and secret keys into `.env`. Then give the app's database
role a password of at least 16 characters:

```bash
APP_DB_PASSWORD='choose-16-or-more-characters' pnpm db:app-password
```

Put the same password into `DATABASE_URL` in `.env`, in place of `change-me`, and
start the app:

```bash
pnpm db:seed                # a demo company with tickets
pnpm dev                    # http://localhost:3000
```

| Try                  | Where or with                                |
| -------------------- | -------------------------------------------- |
| Sign in as the owner | `dev@example.com` / `Password123!`           |
| Sign in as an agent  | `dev+agent@example.com`, same password       |
| Write in as customer | http://localhost:3000/support/demo-bike-shop |
| Read the mail        | http://localhost:54324 (Mailpit, local only) |

`pnpm db:reset` recreates the database and loses the `app_server` password: run
`pnpm db:app-password` and `pnpm db:seed` again. Every environment variable is
validated at boot; [`.env.example`](.env.example) is the annotated list.

## Test it

```bash
pnpm typecheck && pnpm lint && pnpm test    # types, Biome, Vitest
pnpm db:test                                # pgTAP; needs the local stack
```

The browser tests run a production build, which insists on the mail and job
settings. Add them to `.env` once:

```bash
cat >> .env <<EOF
EMAIL_FROM_ADDRESS=helpdesk@example.com
MAILPIT_URL=http://127.0.0.1:54324
JOB_SECRET=$(openssl rand -hex 32)
EOF
pnpm exec playwright install chromium
pnpm build && pnpm test:e2e
```

More: [testing](docs/guides/testing.md).

## What has been verified

- Typecheck, lint, unit tests and a production build pass.
- The pgTAP files have run against Supabase's Auth and Storage services on plain
  Postgres 16, with stand-ins for other platform parts, not on Supabase's own
  stack ([details](docs/guides/testing.md#database-tests-pgtap)).
- The CI job that runs the database and browser tests has not run yet
  ([CI/CD](docs/operations/ci-cd.md)).
- Nothing has been checked on a hosted project. The list of what to check is in
  [deployment](docs/operations/deployment.md#check-on-a-hosted-project).

## More

- [Documentation](docs/README.md): architecture, guides, reference, operations
  and contributing. `make help` lists developer shortcuts.
- [Security](docs/operations/security.md), and [SECURITY.md](SECURITY.md) for
  reporting a vulnerability.
- [License](LICENSE).
