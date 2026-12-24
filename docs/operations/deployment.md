# Deployment

The app is a stateless Node server (the Docker image from the repository's
`Dockerfile`, or the standalone build). Around it you need a **hosted Supabase
project** (Auth, Postgres and Storage), a Redis for rate limiting (Upstash) and
HTTPS in front.

> **Not verified against a hosted project.** Everything below follows from the
> code, the migrations and `supabase/config.jsonc`. No step here has been run on a
> hosted Supabase project, and several properties can only be confirmed on one.
> Work through [Check on a hosted project](#check-on-a-hosted-project) after the
> first deploy, and do not call the deployment ready before that.

## What you need

| Component              | Requirement                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| App runtime            | The `runner` image, or Node >= 26.15 running the standalone build                                                                            |
| Supabase project       | Auth, Postgres and Storage. Create it with the same Postgres major version as `db.major_version` in `supabase/config.jsonc` (17)             |
| Redis (Upstash)        | An Upstash Redis REST URL and token: rate limiting is on by default in production, and the app refuses to boot without them                  |
| Email                  | Auth mail is sent by Supabase Auth (use your own SMTP provider). The app's own mail goes through the Brevo API ([Email](../guides/email.md)) |
| Scheduler              | `pg_cron` and `pg_net` call `POST /api/jobs/scheduled` every minute; needs two Vault secrets ([Scheduled work](#scheduled-work))             |
| HTTPS                  | Terminated by your proxy or platform. HSTS and secure cookies assume it                                                                      |
| A machine with the CLI | For migrations: a checkout and `pnpm install`. The runtime image has neither migrations nor the Supabase CLI                                 |

If you use the standalone build without Docker: `next build` copies `.env` into
`.next/standalone/`. Delete that copy before moving the folder anywhere, and give
the server real environment variables.

## Deploy plan

Run these in order. The first four steps happen before the app is deployed.

On Vercel, use [Hosting on Vercel, Supabase and Brevo](#hosting-on-vercel-supabase-and-brevo)
in place of building and starting the image.

1. **Create the hosted project** and note the project reference and the
   database password.
2. **Configure Auth** in the Supabase dashboard so that it matches
   `supabase/config.jsonc`, which is the reference for the hosted project too.
   The table [below](#auth-settings-to-match) lists what to compare. Paste the
   five HTML files in `supabase/templates/` into the matching email templates;
   each shows `{{ .Token }}` because the app asks for codes, not links.
3. **Link the project and preview the migrations**:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <project-ref>
   pnpm db:push --dry-run
   ```

   `db:push` is `supabase db push --remote`. In CLI 3.6 `db push` acts on the
   **local** database unless `--remote` is given, so the script always means the
   linked project. Read the dry-run output: it must list the migrations you have not applied yet
   and nothing else.
4. **Apply them, then give the runtime role a password**:

   ```bash
   pnpm db:push
   APP_DB_PASSWORD="$(openssl rand -hex 24)" pnpm db:app-password
   ```

   `db:app-password` connects with `DIRECT_URL` (the owner, `postgres`: the direct
   or session-pooler string from the dashboard) and sets the password of
   `app_server`. Keep the value; it goes into `DATABASE_URL`. The first migration
   stops with an explicit error if the migration role cannot read and delete
   `auth.sessions`.
5. **Build the image** with the production public values (they are baked in):

   ```bash
   docker build \
     --build-arg NEXT_PUBLIC_APP_URL=https://app.example.com \
     --build-arg NEXT_PUBLIC_APP_NAME="My App" \
     -t my-app .
   ```

   Or pull the image CI published to GHCR (it carries whatever the repository
   variables said at build time). No secret is needed at build time.
6. **Start the app** with the environment below, behind your proxy
   ([configure the client IP](#running-behind-a-reverse-proxy) first).
7. **Verify**: `GET /api/health` returns `200`, sign up and check that the code
   arrives, then go through
   [Check on a hosted project](#check-on-a-hosted-project) and the
   [production checklist](security.md#production-checklist).

### Auth settings to match

The values in `supabase/config.jsonc`, to compare with the dashboard of the hosted
project. Dashboard labels change, so the names below are the config keys.

| Setting (`auth.*`)                                                                   | Value                                                               |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `site_url`                                                                           | the public origin, for example `https://app.example.com`            |
| `additional_redirect_urls`                                                           | `https://app.example.com/auth/callback**` (the OAuth return leg)    |
| `enable_signup`, `enable_anonymous_sign_ins`, `enable_manual_linking`                | `true`, `false`, `false` (or off for sign-up if you want it closed) |
| `jwt_expiry`                                                                         | 3600                                                                |
| `enable_refresh_token_rotation`, `refresh_token_reuse_interval`                      | on, 10                                                              |
| `minimum_password_length`, `password_requirements`                                   | 8, lowercase + uppercase + digits                                   |
| `email.enable_confirmations`                                                         | on                                                                  |
| `email.double_confirm_changes`, `secure_password_change`, `require_current_password` | on, on, on                                                          |
| `email.otp_length`, `email.otp_expiry`, `email.max_frequency`                        | 6, 300 seconds, 60 seconds                                          |
| `sessions.timebox`                                                                   | 168h, if the plan offers it (the database limit applies regardless) |
| `rate_limit.*`                                                                       | the four values in the file, or your own                            |
| `email.notification.password_changed`, `email_changed`                               | on, with the templates in `supabase/templates/`                     |
| `external.google`, `external.github`                                                 | only if you list the provider in `AUTH_OAUTH_PROVIDERS`             |

The Data API must not expose the `app` or `private` schemas (`api.schemas`
lists only `public` and `graphql_public`); keep it that way on the hosted
project.

## Hosting on Vercel, Supabase and Brevo

The free-tier setup: the app on Vercel (Hobby), Postgres, Auth and Storage on
Supabase (Free), rate limiting on Upstash (Free) and mail through Brevo (Free).
It replaces building and starting the Docker image above; the Supabase, Auth
and verification parts still apply.

Creating the accounts, entering payment details if a provider asks for them,
verifying the sender address and pasting secrets into dashboards are done by
the project owner. Check each provider's current limits before changing a hosted
setting; they change.

### Limits of the free tiers

| Provider | Limit that matters here                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel   | Hobby is for non-commercial use. One function region. Request bodies are capped at 4.5 MB                                                                   |
| Supabase | A free project is paused after a week with too little database activity                                                                                     |
| Upstash  | 500,000 Redis commands a month                                                                                                                              |
| Brevo    | 300 emails a day. A sender address on a free mail provider is replaced with Brevo's own, so some messages may land in spam. Supabase Auth shares this quota |

### Supabase

1. Create the project in the region closest to your users, with Postgres 17.
2. Apply the migrations and give `app_server` a password as described in the
   deploy list above. `DIRECT_URL` is the owner connection for that script. The
   direct host is IPv6 only, so from an IPv4-only machine use the **session
   pooler** string (port 5432, user `postgres.<project-ref>`).
3. `DATABASE_URL` is the **transaction pooler** string: port 6543 and the user
   written `app_server.<project-ref>`. Copy the host from the Connect dialog; its
   name cannot be derived from the region. Percent-encode any reserved character
   in the password (a password from `openssl rand -hex 24` needs none). The app
   needs no driver setting for transaction mode: it uses no named prepared
   statements, and `withRls` sets the role and claims with `set_config(..., true)`
   inside one transaction.
4. Download the CA certificate from Database Settings and put its PEM in
   `DATABASE_CA_CERT`. Without it the verified TLS connection fails for a
   certificate the system does not trust.

### Brevo, for Supabase Auth mail

Supabase's built-in sender only delivers to members of your Supabase
organization and is limited to two messages an hour, so sign-up codes to anyone
else need custom SMTP.

1. Verify one sender address in Brevo. Use exactly that address as the sender in
   Supabase.
2. Create an **SMTP key** (Settings, SMTP and API). The relay accepts SMTP keys
   only, not API keys.
3. In Supabase, Authentication, SMTP settings: host `smtp-relay.brevo.com`, port
   `587`, username your Brevo login email, password the SMTP key, sender the
   verified address.
4. Vercel and Supabase have no fixed outgoing address, so leave Brevo's
   authorized-IP restriction off for the key.
5. Turning custom SMTP on in the dashboard raises Supabase's email limit to 30
   an hour (`auth.rate_limit.email_sent`). Keep it below what you want Brevo's
   daily quota to carry.
6. Request transactional sending in Brevo if it has not been enabled for the
   account.

Brevo's own guide for Supabase asks for a sender on a domain you have verified
with SPF and DKIM. Sending from a single verified address without a domain is
not confirmed to work: try sign-up with addresses at several providers and look
in the Auth logs. A verified domain fixes deliverability later.

### Brevo, for the app's own mail

The app sends invitations itself, through Brevo's HTTP API, not through the SMTP
relay above.

1. Create an **API key** (Settings, SMTP and API). It is a different key from the
   SMTP key.
2. Leave Brevo's authorized-IP restriction off for it, for the reason in the
   list above.
3. Set `EMAIL_FROM_ADDRESS` to the address you verified in Brevo, and
   `BREVO_API_KEY` to the key. Brevo rejects a sender it has not verified, and
   the mail then fails and is retried until it gives up.

Both variables are listed under [Vercel](#vercel). The mail shares the 300 a day
with Auth mail; the app hands out at most 200 in a rolling 24 hours (50 per
company), see [Database security](../architecture/database-security.md#mail).

### Vercel

1. Create the project (Hobby) with the Vercel CLI, without connecting the Git
   repository. GitHub Actions deploys it: see [Vercel deploys](vercel-deploy.md).
2. Set these environment variables for Production:

   | Variable                                                          | Value                                                                              |
   | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
   | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_NAME`                     | The public origin and the app name. They are read at build time, so set them first |
   | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | From the Supabase dashboard                                                        |
   | `DATABASE_URL`, `DATABASE_CA_CERT`                                | As above                                                                           |
   | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`              | From the Upstash console                                                           |
   | `EMAIL_FROM_ADDRESS`, `BREVO_API_KEY`                             | The verified sender and the Brevo API key                                          |
   | `JOB_SECRET`                                                      | `openssl rand -hex 32`; same value as the Vault secret `job_secret`                |
   | `ENABLE_EXPERIMENTAL_COREPACK`                                    | `1`, so the build uses the pnpm version in `packageManager`                        |
   | `RATE_LIMIT_TTL`, `RATE_LIMIT_MAX`                                | `10`, `30`                                                                         |
   | `AUTH_RATE_LIMIT_TTL`, `AUTH_RATE_LIMIT_MAX`                      | `10`, `10`                                                                         |
   | `CLIENT_IP_HEADER`                                                | `x-real-ip`                                                                        |

   The schema default of 5 requests per 60 seconds is too strict for real use.
3. **Node.js.** Vercel selects the version from `engines.node`. The range
   `>=26.15.0` allows Node 26, which Vercel supports for builds and functions.
   Pin it to `26.x` in `package.json` if a later major should not be picked up
   automatically. A prebuilt deployment (`vercel build` then `vercel deploy
   --prebuilt`) needs a CLI new enough for Node 26 functions: 65.8.0 or later.
4. **Region.** New projects run functions in `iad1` (Washington, D.C.). Hobby
   allows one region. Set the one nearest your Supabase project in Settings,
   Functions, or with `regions` in `vercel.json`. A function far from the
   database adds its round trip to every query.
5. **Client IP.** Vercel sets `x-real-ip` itself and overwrites any value the
   client sends, so `CLIENT_IP_HEADER=x-real-ip` is safe there and
   `TRUSTED_PROXY_HOPS` is not used.
6. Set the site URL and redirect URLs in Supabase Auth to the Vercel origin.

The build runs `pnpm build` with real environment validation, so a missing
variable fails the deployment with the name of the variable.

### Scheduled work

Every minute the database calls the app so that mail that failed, or whose
request ended before it was sent, goes out. `pg_cron` runs the schedule and
`pg_net` makes the request; the migration `scheduled_work` creates the schedule
and `private.run_scheduled_work()`. The function does nothing until Vault holds
two secrets, which is why a local stack and CI never call anything. Creating
them is the project owner's job, once, in the Supabase SQL editor:

```sql
select vault.create_secret('https://<your app origin>', 'app_url');
select vault.create_secret('<the value of JOB_SECRET>', 'job_secret');
```

`app_url` is the public origin with no path. `job_secret` must equal `JOB_SECRET`
in Vercel, which has to be set (and the app redeployed) before the first call
can succeed. Do not put either value in the repository.

**Check that it runs.** After a minute or two:

```sql
select status, return_message, start_time
from cron.job_run_details order by start_time desc limit 5;

select id, status_code, error_msg, created
from net._http_response order by created desc limit 5;
```

The first lists the runs of the schedule (`succeeded`), the second the answers
the app gave: `status_code` 200. A 401 means the two secrets differ. No rows at
all means Vault is missing one of them, or the extensions are not enabled.

**Rotate the secret.** Set the new `JOB_SECRET` in Vercel and redeploy, then
update Vault:

```sql
select vault.update_secret(id, '<new value>') from vault.secrets where name = 'job_secret';
```

Requests made between the two changes get 401 and the mail waits for the next minute.
Rotate it at once if it may have leaked: see
[Security](security.md#the-job-secret-passes-through-a-queue-that-database-roles-can-read).

**Pause it.** `select cron.unschedule('scheduled-work');` stops the calls;
re-running the migration's `cron.schedule(...)` line restores them.

### Check the deployment

- `GET /api/health` returns 200.
- `POST /api/jobs/scheduled` without a header returns 401.
- Sign up with an address outside your Supabase organization and confirm the
  code arrives.
- Sign in, upload an avatar and revoke a session.
- Repeated requests return 429.
- A request with a forged `x-real-ip` header is still limited under the real
  address: send more than the limit with a different forged value each time
  and expect 429.

## Production environment

Set these in your platform's secret store, never in the image or in a file in the
repository:

| Variable                                                                                                   | Value                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                                                 | `production` (the image sets it; do not override it with `development`)                                                |
| `SUPABASE_URL`                                                                                             | `https://<project-ref>.supabase.co`                                                                                    |
| `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`                                                          | `sb_publishable_...` and `sb_secret_...`. The secret key bypasses RLS: server only, never `NEXT_PUBLIC_`, never logged |
| `DATABASE_URL`                                                                                             | the **pooler** string with the user written `app_server.<project-ref>` and the password from step 4                    |
| `DATABASE_CA_CERT`                                                                                         | the database CA as PEM (`\n` allowed). TLS is verified for every non-local host unless you set `DATABASE_SSL=disable`  |
| `AUTH_OAUTH_PROVIDERS`                                                                                     | optional: `google`, `github` or both                                                                                   |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                                                       | from the Upstash console                                                                                               |
| `EMAIL_FROM_ADDRESS`, `BREVO_API_KEY`                                                                      | the verified sender and the Brevo API key; production refuses to boot without them                                     |
| `JOB_SECRET`                                                                                               | 32 or more characters, required in production; same value as the Vault secret `job_secret`                             |
| `RATE_LIMIT_TTL`, `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_*`, `BACKGROUND_RATE_LIMIT_MAX`, `API_RATE_LIMIT_MAX` | tuned for real traffic (schema defaults: 5 per 60 s for pages, auth and per-user actions)                              |
| `CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`                                                                   | see [below](#running-behind-a-reverse-proxy)                                                                           |

`DIRECT_URL` is not needed at runtime. Leave it out of the app's environment; it
belongs to the machine that runs `db:app-password`.

Full list: [Environment variables](../reference/environment-variables.md).

## Running behind a reverse proxy

Rate limits, the IP stored with each session and the IP that Supabase Auth
rate-limits all come from the client IP. Next.js 15 and later cannot read it from
the socket, so the app reads a header, and that header must be one **only your
proxy can set**. A header a client can send freely lets it pick its own rate-limit
bucket and the address Supabase sees.

| Your proxy                                                                                                   | Configure                                                                               |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Sets a single-value header (Cloudflare `cf-connecting-ip`; nginx `proxy_set_header X-Real-IP $remote_addr;`) | `CLIENT_IP_HEADER` to that header. The last value is used                               |
| Only appends to `x-forwarded-for`                                                                            | `TRUSTED_PROXY_HOPS` = number of proxies and load balancers you run in front of the app |

For `x-forwarded-for` the client is the entry `TRUSTED_PROXY_HOPS` places from
the **right**: each proxy appends what it saw, and everything to its left may have
been written by the client. Example: with client, Cloudflare, load balancer, app,
the app receives `x-forwarded-for: <client>, <cloudflare ip>`. There are two
trusted proxies, so set `TRUSTED_PROXY_HOPS=2` and the client is the second entry
from the right.

What happens with the chosen value (`src/server/resolve-client-ip.ts`,
`src/server/supabase/auth-key.ts`):

- It must be an IP address (IPv4 or IPv6; a port or IPv6 brackets are stripped).
  Anything else, and a missing header, count in one shared `anonymous` bucket.
- It is sent to Supabase Auth as `Sb-Forwarded-For`, and only together with the
  **secret** key and only when it is a valid IP. With no valid IP the app uses the
  publishable key and sends nothing, so Supabase sees only the server's address.
- Supabase honours `Sb-Forwarded-For` only if it is enabled on the hosted project.
  That setting is on the
  [list of things to check](#check-on-a-hosted-project).

Do not expose the app's port to the internet around the proxy: a request that
skips it carries whatever header the client wrote. Restrict the origin to your
proxy's addresses.

If requests share a single `anonymous` bucket, "everyone is rate limited
together" is the symptom. The cause is almost always a wrong header name, a proxy
that does not set it, or a value that is not an IP.

More: [Client IP and proxies](security.md#client-ip-and-proxies) and
[Rate limiting](../architecture/rate-limiting.md#client-ip-resolution).

## Health checks and probes

`GET /api/health` returns `200` when the database answers `select 1` as
`app_server` and `503` otherwise, with no detail in the body. One probe is shared
per instance for five seconds. The image's `HEALTHCHECK` uses it. Use it for
Kubernetes readiness and liveness probes or load balancer checks.

It requires no authentication and is not rate limited. It does not check Redis,
Supabase Auth or Storage.

## Scaling out

The app is stateless: sessions live in Supabase, data in Postgres and rate-limit
counters in Redis. You can run several instances behind a load balancer.
Requirements:

- the same environment on every instance;
- a shared Redis (Upstash), so limits are global;
- migrations run once per release from one place, not once per instance.

The Next.js build cache and any ISR cache are per instance.

## Release and rollback

- Tag releases `vX.Y.Z` to get semver image tags from CI.
- Deploy by image tag or digest, not `latest`.
- Apply migrations (`pnpm db:push`) **before** the new app version starts, and
  write them so that the previous version still works: see
  [safe schema changes](../guides/database-and-migrations.md#safe-schema-changes).
- Roll back by redeploying the previous image. That is only safe if the schema
  change was backward compatible; migrations are not rolled back automatically.

## Post-deploy smoke test

```bash
curl -fsS https://app.example.com/api/health
curl -sI https://app.example.com/signin | grep -i -E 'content-security-policy|strict-transport'
```

The Playwright suite needs the Mailpit mail catcher of the local stack to read
codes and `SUPABASE_SECRET_KEY` and `DIRECT_URL` to create users, so do not point
it at a production project (`E2E_BASE_URL` makes it skip starting a server, and
nothing more). The anonymous smoke spec, `e2e/smoke.spec.ts`, needs only a
reachable app and database.

## Check on a hosted project

These properties **cannot be verified on a local stack** and have **not been
verified**. Local database tests ran against stand-in `auth` and `storage`
tables on Postgres 16, not Supabase's real schemas (and `config.jsonc` says
17). Check each item on the hosted project, ideally a staging one, before real
users arrive. Tick them off in your own copy; there is no automated check.

| #   | Check                                                                                                                                  | How to check it                                                                                                                                                                                                                                                                                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **The `app_server` grant and the pooler login (`app_server.<project-ref>`)** work, and the role has no privileges of its own           | Connect with `DATABASE_URL` through the pooler. `select current_user` returns `app_server`; `select * from app.profiles` fails with "permission denied"; `GET /api/health` is `200`; signing in works. As the owner: `select rolcanlogin, rolinherit, rolbypassrls from pg_roles where rolname = 'app_server'` is `t, f, f`                                          |
| 2   | **The migration role can read and delete `auth.sessions`**, and keeps doing so                                                         | The first migration raises if `has_table_privilege('auth.sessions', 'select')` or `'delete'` is false for the role running it, so a successful `db:push` proves it for that moment. The `private` functions run with that role's rights, so confirm it again after Supabase upgrades                                                                                 |
| 3   | **Triggers on `auth.users` still fire** after `revoke all on all functions in schema private from public`                              | Sign up a test user. A row in `app.profiles` (role `user`) and a "Welcome!" notification must exist. If the profile is missing, sign-up would have failed or produced an account the app cannot see                                                                                                                                                                  |
| 4   | **Policies on `storage.objects`** exist and behave: the owner and members of the same company read, others do not, no anonymous access | `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'` lists `avatars_select`, `avatars_insert_own`, `avatars_delete_own`. Upload an avatar as one user; another user and an anonymous request must get 404 from `/api/avatars/...`                                                                                             |
| 5   | **`Sb-Forwarded-For` is enabled** on the project                                                                                       | Make Auth requests from two different client IPs through the real proxy and confirm in the Auth logs that Supabase sees each visitor's address rather than the server's. If it does not, every visitor shares one Supabase rate-limit bucket                                                                                                                         |
| 6   | **Dashboard Auth settings match `config.jsonc`**                                                                                       | Compare each row of [the table above](#auth-settings-to-match). A code that does not arrive, a link instead of a code in an email, or an old password accepted after a change usually means a setting differs                                                                                                                                                        |
| 7   | **The session time-box is available on your plan**                                                                                     | Look for the setting in the dashboard. If it is missing, the 7-day limit still holds because the database enforces it (`private.session_max_age()`); only the Auth server's own limit is absent                                                                                                                                                                      |
| 8   | **The CLI ignores `supabase/migrations/meta`**                                                                                         | `pnpm db:push --dry-run` must list only the `.sql` files not applied yet, with no warning about the `meta` folder                                                                                                                                                                                                                                                    |
| 9   | **OAuth and Upstash** work: neither has been tested                                                                                    | OAuth: enable a provider, list it in `AUTH_OAUTH_PROVIDERS`, sign in, land on `/dashboard`. Upstash: with a real URL and token, exceed a limit and expect `429` with `Retry-After`; with a wrong token expect `503` (fail closed)                                                                                                                                    |
| 10  | **Postgres version**: local tests used 16, `config.jsonc` says 17                                                                      | Run `pnpm db:test` on a real local stack (CI does this in `database-and-e2e`, which has not run either) and against the hosted version                                                                                                                                                                                                                               |
| 11  | **The minute job reaches the app**: `pg_cron` and `pg_net` are enabled by the migration, and `net._http_response` shows 200            | Follow [Scheduled work](#scheduled-work): `cron.job_run_details` shows `succeeded` and `net._http_response` shows `status_code` 200. Local tests used a stand-in for `pg_net`; only `pg_cron` was real. Confirm too that `app_server` can read `net.http_request_queue` ([Security](security.md#the-job-secret-passes-through-a-queue-that-database-roles-can-read)) |

Also not exercised anywhere: the Docker image build and the compose `app`
profile in a Docker-enabled environment, and the CI job `database-and-e2e`
([CI/CD](ci-cd.md)).

Go through the [production checklist](security.md#production-checklist) before
launch.
