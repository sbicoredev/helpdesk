# Helpdesk

A multi-company helpdesk. Each company gets its own workspace, and its team
answers customers by ticket. Companies share one database; Postgres row level
security (RLS) keeps their data apart.

The tenant and ticket features are still being built. What works today is the
foundation they sit on: accounts, sessions, avatars, in-app notifications and
the security model described below.

## How it fits together

- **The browser never talks to Supabase.** There is no browser Supabase client
  and no public Supabase key. Sign-in, sign-up, codes, password changes and
  uploads all go through Server Actions. The session lives in httpOnly cookies
  that `@supabase/ssr` writes on the server.
- **The server learns who is calling in one place**: `getClaims()` (a verified
  JWT), then a profile read under RLS. A revoked session, a banned user or a
  session older than 7 days reads nothing, even while the token is still valid.
- **The database is the authority.** The app connects as `app_server`, a role
  with no table privileges that switches to `authenticated` for each
  transaction. Tables are in schema `app`, privileged functions in schema
  `private`; neither is exposed to the Supabase Data API.

Details: [architecture overview](docs/architecture/overview.md),
[database security](docs/architecture/database-security.md).

## Stack

| Layer          | Technology                                                             |
| -------------- | ---------------------------------------------------------------------- |
| Framework      | Next.js 16 (App Router, RSC), TypeScript                               |
| Auth           | Supabase Auth: email and password, 6-digit email codes, optional OAuth |
| Database       | Supabase Postgres, Drizzle ORM (server only), RLS                      |
| Storage        | Supabase Storage, private `avatars` bucket                             |
| Validation     | Zod 4                                                                  |
| Server Actions | next-safe-action                                                       |
| UI             | Tailwind CSS 4, shadcn/ui, TanStack Query                              |
| Rate limiting  | Upstash Redis (local: Valkey and a REST shim)                          |
| Lint           | Biome with Ultracite                                                   |
| Tests          | Vitest, Playwright, pgTAP                                              |
| Local infra    | Supabase CLI (Postgres, Auth, Storage, Mailpit) and Docker Compose     |

## Run it locally

You need Node 26.15 or newer, pnpm 12.29 or newer, and Docker.

```bash
pnpm install
pnpm supabase:start         # Postgres, Auth, Storage, Mailpit; prints two keys
cp .env.example .env        # paste the publishable and secret keys into it
pnpm docker:up              # Valkey for rate limiting (optional locally)

# Give the app's database role a password and put the same one in DATABASE_URL
APP_DB_PASSWORD='choose-16-or-more-characters' pnpm db:app-password

pnpm db:seed                # dev@example.com / Password123! (local stack only)
pnpm dev                    # http://localhost:3000
```

Mail from the local stack arrives in Mailpit at http://localhost:54324.
`pnpm db:reset` recreates the database and loses the `app_server` password: run
`pnpm db:app-password` and `pnpm db:seed` again.

Every environment variable is validated at boot ([`src/shared/env`](src/shared/env)).
[`.env.example`](.env.example) is the annotated list; the reference is
[environment variables](docs/reference/environment-variables.md).

## Test it

```bash
pnpm typecheck && pnpm lint && pnpm test    # types, Biome, Vitest
pnpm db:test                                # pgTAP; needs the local stack
pnpm build && pnpm test:e2e                 # Playwright; needs the local stack, .env and pnpm docker:up
```

After `pnpm db:reset`, run `pnpm db:app-password` and `pnpm db:seed` before the
browser tests. What each layer covers and how to write tests:
[testing](docs/guides/testing.md). CI runs the same checks on every pull
request: [CI/CD](docs/operations/ci-cd.md).

## More

- [`docs/`](docs/README.md): getting started, architecture, guides, reference,
  operations and contributing. `make help` lists developer shortcuts.
- [Deployment](docs/operations/deployment.md) and [Docker](docs/operations/docker.md).
- [Security](docs/operations/security.md), and [SECURITY.md](SECURITY.md) for
  reporting a vulnerability.
- [LICENSE](LICENSE).
