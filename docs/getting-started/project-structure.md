# Project structure

```
src/
  app/                    Routing only: pages and layouts call into features and server
    (auth)/               sign-in, sign-up, verify-email, forgot/reset password, onboarding
    (dashboard)/dashboard dashboard, notifications, users, permissions, settings/*
    (portal)/             what customers see without an account: support/[slug], embed/[slug]
    (site)/               public pages
    api/                  session, avatars/[...path], health, jobs/scheduled
    auth/callback/        OAuth code exchange
    sitemap.ts robots.ts manifest.ts global-error.tsx not-found.tsx
  features/               one folder per feature
    auth/                 forms, auth-service, cookies, profile table definition
    settings/             profile, email change, password, sessions
    notification/         the worked example: schema, repository, service, actions, hooks, UI
    workspaces/           companies, their members and invitations: onboarding, team page, membership lookup
    portal/               what customers see: the ticket form, the private ticket page, link tokens
    tickets/              ticket and message tables, the agents' ticket list and the page of one ticket
    email/                outbox delivery: provider requests, templates, the delivery loop
    theme/                theme customizer
  server/
    actions/              next-safe-action clients, ActionError, middleware
    auth/                 getCurrentSession, getCurrentMembership, guards, device recording
    db/                   Drizzle client (withRls, asServer), schema aggregator, TLS
    supabase/             server clients, cookie options, key selection
    storage/              avatar helpers, image type detection
    rate-limit/           limiters, request classification, OTP limits, responses
    get-ip.ts resolve-client-ip.ts job-auth.ts
    content-security-policy.ts
  shared/                 components, validated env, constants, hooks, utils
  configs/                site, dashboard navigation, auth configuration
  proxy.ts                session refresh, page rate limit, first dashboard gate
supabase/
  config.jsonc            local stack and Auth settings
  migrations/             SQL applied by the Supabase CLI (+ Drizzle's meta/)
  templates/              Auth email templates
  tests/database/         pgTAP tests
e2e/                      Playwright specs and helpers
scripts/                  seed.ts, set-app-password.ts, start-standalone.sh
```

## Rules that keep it tidy

- `src/app` holds routing. Logic lives in `features/*` and `server/*`.
- A feature folder is self-contained: `server/` (db-schema, repository, service),
  `schemas.ts`, `actions/`, `hooks/`, `components/`, and an `index.ts` that
  exports only client-safe code. Keep `server/` modules out of the barrel.
- Modules that must never reach the browser start with `import "server-only"`.
- Only `src/server/db/client.ts` creates database connections, and it exports
  `withRls` and `asServer`, not the Drizzle instance.
- Only `src/server/supabase/clients.ts` creates Supabase clients. There is no
  browser client.
- Import with the `~/` aliases (`~/server/...`, `~/features/...`, `~/env/...`).
