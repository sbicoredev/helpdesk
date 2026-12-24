# Security

What the template does for you, what you must configure, what it does not do,
and how to report a problem. To report a vulnerability privately, see
[`SECURITY.md`](../../SECURITY.md). The database side (roles, RLS, grants,
session lifetime) is in [Database security](../architecture/database-security.md).

Where a claim says "checked by a test", the test is named. Where nothing is
named, it comes from reading the code and has not been exercised against a real
Supabase stack or a hosted project; see
[Check on a hosted project](deployment.md#check-on-a-hosted-project).

## Built-in controls

| Area                 | Control                                                                                                                                                                                                                                                                                                                                                                                   | Where                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Headers              | HSTS (2 years, `includeSubDomains`, `preload`), `X-Frame-Options: DENY` (all but `/embed/`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` denying camera, microphone, geolocation                                                                                                                                          | `next.config.ts`                                                                                                                     |
| CSP                  | Static Content-Security-Policy, see [below](#content-security-policy)                                                                                                                                                                                                                                                                                                                     | `src/server/content-security-policy.ts`, `next.config.ts`                                                                            |
| Framing              | No page may be framed, except the public form under `/embed/` by the sites its company lists (none by default)                                                                                                                                                                                                                                                                            | `src/proxy.ts`, `src/features/portal/server/embed-policy.ts` (checked by `embed-policy.test.ts`)                                     |
| Browser and Supabase | The browser never talks to Supabase: no browser client, no public Supabase key, `connect-src 'self'`. Session cookies are httpOnly, so page script cannot read the tokens                                                                                                                                                                                                                 | `src/server/supabase/cookie-options.ts`                                                                                              |
| Identity             | `getClaims()` verifies the JWT signature; then a profile read under RLS must succeed, which fails for a revoked, banned or expired session even while the token is valid                                                                                                                                                                                                                  | `src/server/auth/get-current-session.ts`                                                                                             |
| Database             | The app logs in as `app_server` (no table privileges, no `BYPASSRLS`) and switches to `authenticated` per transaction. Column grants stop users writing their own email or ban fields                                                                                                                                                                                                     | [Database security](../architecture/database-security.md), `src/server/db/client.ts`                                                 |
| Roles                | In `app.memberships`, never in `user_metadata`                                                                                                                                                                                                                                                                                                                                            | `supabase/migrations`                                                                                                                |
| Sessions             | Absolute 7 days, enforced in the database and by the Auth time-box; secure cookies in production; other sessions end on password change, all end on password reset                                                                                                                                                                                                                        | [Database security](../architecture/database-security.md#session-lifetime)                                                           |
| Sign-in and codes    | Email confirmation required; 6-digit codes valid 300 s; password rules in `supabase/config.jsonc` and `passwordValidator`; the sign-up and reset answers do not reveal whether an address has an account                                                                                                                                                                                  | `supabase/config.jsonc`, `src/features/auth/server/auth-service.ts`                                                                  |
| Sensitive actions    | Email change needs a code from **both** addresses; password change and account deletion re-check the password (5 guesses per 15 minutes per user); an OAuth-only account must have signed in within 24 hours; the owner of a workspace must delete it before the account                                                                                                                  | `src/features/settings/server/profile-service.ts`                                                                                    |
| Authorization        | Row Level Security and the `private` functions decide in the database; the guards and the action clients are a first check in front of them                                                                                                                                                                                                                                               | [Server actions](../architecture/server-actions.md), `src/server/auth/guards.ts`                                                     |
| Page checks          | `proxy.ts` is only a first gate. Every dashboard page and layout calls `requireSession()` or `requireMembership()`, because layouts do not re-render on soft navigation                                                                                                                                                                                                                   | `src/app/(dashboard)`                                                                                                                |
| Rate limiting        | Pages, background requests, Server Actions, API routes, one-time codes per address, password guesses per user; fails closed                                                                                                                                                                                                                                                               | [Rate limiting](../architecture/rate-limiting.md)                                                                                    |
| Client IP            | Read from a configured trusted header, never the spoofable left-most `x-forwarded-for` entry, and only if it is an IP address                                                                                                                                                                                                                                                             | `src/server/resolve-client-ip.ts` (checked by `resolve-client-ip.test.ts`)                                                           |
| Input validation     | Zod on every Server Action; no schema accepts a user id or role for the current user                                                                                                                                                                                                                                                                                                      | `features/*/schemas`                                                                                                                 |
| Open redirects       | `getSafeRedirectPath` allows only same-origin relative paths; the OAuth callback builds its target from the configured origin, never from the `Host` header                                                                                                                                                                                                                               | `src/shared/utils/safe-redirect.ts` (checked by `safe-redirect.test.ts`), `src/app/auth/callback/route.ts`                           |
| Notification links   | `href` must be a path on this site, by the same rule as redirects: `createNotification` rejects others, and the card shows no button for one already stored                                                                                                                                                                                                                               | `src/features/notification` (checked by `notification-service.test.ts`, `notification-card.test.tsx`)                                |
| Uploads              | 2 MiB limit, type from the file's own bytes (PNG, JPEG, WebP; SVG refused), a random object name, a private bucket, served through `/api/avatars` with `nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. EXIF data is **not** stripped                                                                                                                                | `src/server/storage`, `src/app/api/avatars` (type check: `image-type.test.ts`)                                                       |
| Ticket files         | 4 MiB and 3 per message; type from the file's own bytes (PNG, JPEG, WebP, PDF); a private bucket with no policy; an object path made from ids only; always sent as a download with `nosniff` and a sandboxing CSP, after the database has allowed it. A customer is allowed by the ticket link; the upload link of a new ticket lasts 15 minutes and can only attach to its first message | `src/features/attachments`, `src/app/api/attachments`, [Database security](../architecture/database-security.md#a-customers-files)   |
| Job endpoint         | `POST /api/jobs/scheduled` accepts only `Authorization: Bearer <JOB_SECRET>`, compared as SHA-256 digests in constant time; with no secret configured it accepts nothing. See [below](#the-scheduled-job)                                                                                                                                                                                 | `src/server/job-auth.ts`, `src/app/api/jobs/scheduled/route.ts` (checked by `job-auth.test.ts`, `route.test.ts`, `e2e/jobs.spec.ts`) |
| Flow cookies         | `sign-up-email` and `email-otp`: httpOnly, `SameSite=Lax`, `Secure` in production, 24 hours                                                                                                                                                                                                                                                                                               | `src/features/auth/server/cookies.ts`                                                                                                |
| Database transport   | TLS with certificate checking for every non-local host                                                                                                                                                                                                                                                                                                                                    | `src/server/db/ssl.ts` (checked by `ssl.test.ts`)                                                                                    |
| Secrets              | Validated at boot; only `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_APP_NAME` reach the client bundle; the secret key prefix is checked so the two keys cannot be swapped                                                                                                                                                                                                                      | `src/shared/env`                                                                                                                     |
| Error handling       | Unexpected errors are masked as "Internal server error." and reported; Auth errors map to fixed messages                                                                                                                                                                                                                                                                                  | `src/server/actions/client.ts`                                                                                                       |
| Logging              | No inputs or results in action logs                                                                                                                                                                                                                                                                                                                                                       | `src/server/actions/middleware/logger.ts`                                                                                            |
| Seeding              | `db:seed` refuses a non-local project unless a password is set                                                                                                                                                                                                                                                                                                                            | `scripts/seed.ts`                                                                                                                    |
| Containers           | Non-root user, slim base image without build tools, `.env`, `supabase/`, tests and docs excluded from the image                                                                                                                                                                                                                                                                           | `Dockerfile`, `.dockerignore`                                                                                                        |
| Supply chain         | Trivy gate on fixable HIGH/CRITICAL findings, `pnpm audit`, Dependabot, the scanner action pinned by SHA                                                                                                                                                                                                                                                                                  | [CI/CD](ci-cd.md)                                                                                                                    |
| Indexing             | `/dashboard`, `/onboarding` and `/api/` disallowed in `robots.txt`                                                                                                                                                                                                                                                                                                                        | `src/app/robots.ts`                                                                                                                  |

## Threat model

Who is assumed hostile: an anonymous visitor, a member of another company, a
site that is not the company's own, and whoever gets hold of a customer's link.
The app server, the database owner and the hosting providers are trusted.

### Tenant isolation

A member of one company tries to read or change another's data.

- Row Level Security decides which rows the signed-in user sees. The company
  comes from their membership in the database, never from the request. A message
  cannot point at a ticket of another company (composite foreign key).
- Checked by the pgTAP files in `supabase/tests/database/`, and in the browser
  by `e2e/tickets.spec.ts` and `e2e/attachments.spec.ts`.
- **Residual:** the app tells the database who is calling. Code running in the
  app server, or SQL injected into its connection, could claim to be any user.
  RLS guards against mistakes in the app's queries, not against a compromised
  server.

### Link leakage

A customer's link is forwarded, logged or left on a shared computer.

- Only a hash of the token is stored. A link reads one ticket, never its private
  notes, expires after 30 days and can be revoked by any member of the company.
- The ticket page sends no `Referer`, is not cached and is not indexed.
- **Residual:** whoever holds a working link can read and reply as the customer.
  The token can appear in hosting request logs.

### Form abuse

A script floods the public form, or uses it to send mail to a stranger.

- A hidden trap field, rate limits per IP, and in the database at most 3
  confirmation mails per address an hour and 3 new links per ticket an hour.
- The app's mail is capped at 50 per company and 200 in all over 24 hours.
  Deleting a company does not reset either, and one account can create at most 3
  companies a day.
- A reply mail carries only a link, so a stranger cannot choose what the app
  mails to an address. The company name, up to 60 characters without links, is
  still chosen by whoever creates the company.
- **Residual:** there is no CAPTCHA and addresses are not verified. Anyone can
  sign up and create companies, so a determined attacker can use up the daily
  total and delay every company's mail. Sign-up and code mail is sent by
  Supabase Auth, outside these caps.

### Uploads

A file that is not what it claims, or that runs in the reader's browser.

- The type comes from the file's own bytes, SVG and HTML are refused, the bucket
  is private, and ticket files are always sent as downloads with a sandboxing
  policy. Checked by `e2e/attachments.spec.ts`.
- **Residual:** no virus scanning, and image metadata is kept.

### Framing

Another site puts a page in a frame to trick someone into clicking.

- No page may be framed except the public form, by the sites its company lists.
  See [Framing the public form](#framing-the-public-form). Checked by
  `e2e/embed.spec.ts`.
- **Residual:** this rule under `/embed/` depends on the proxy running.

### Job endpoint

A stranger calls `POST /api/jobs/scheduled`.

- It needs `JOB_SECRET`, compared in constant time. Checked by
  `e2e/jobs.spec.ts`.
- **Residual:** no rate limit, and database login roles can read the secret while
  a request is queued. The secret can only start work that is already queued or
  due. See [The scheduled job](#the-scheduled-job).

## Known limits

Stated plainly, so you can decide what to add:

- **No per-account sign-in lockout, on purpose.** A lockout lets an attacker lock
  victims out. Sign-in is limited per IP (the app's auth limiter and Supabase's
  own per-IP limits). A slow guesser using many IPs against one account is not
  stopped by the app. Consider CAPTCHA or MFA if that matters to you; neither is
  wired in.
- **A code-guessing lockout does exist, and can be abused.** Checks of a one-time
  code are limited per address (5 per 5 minutes, 20 per day). Anyone can use up an
  address's attempts and so block its owner from the code flows (sign-up
  verification, password reset, email change) until the window passes. The owner
  can still sign in with the password. Attempts are not tied to a session, so the
  owner cannot be told apart from the attacker.
- **Sending an email is not limited per address by the app.** This covers code
  resend, the password reset request, sign-up, a sign-in to an unconfirmed
  account (which sends a new code) and the email change request (any new address,
  limited per signed-in user). Resends for one address from 8 different IPs all
  reached Auth. Supabase's `email.max_frequency` and `rate_limit.email_sent` are
  the backstop: not tested here, so make sure the hosted values match.
- **These limits live in the app.** Supabase's Auth API is on the public
  internet. Whoever has the project URL (visible during OAuth sign-in) and the
  publishable key can call it directly and meets only Supabase's own limits. The
  app never sends the key to the browser; keep it that way.
- **EXIF data is not stripped from uploaded pictures.** A photo can carry GPS
  coordinates and device details. The bucket is private and the avatar route serves
  an object only to its owner and the members of the same company, but the bytes are stored as uploaded.
  Re-encode the image on upload if that matters; there is no image library in the
  template.
- **Ticket files are not scanned for viruses.** The type check reads the first
  bytes, so it does not show that a PDF or an image is harmless. Files are only
  ever downloads, and whoever opens one trusts its sender. EXIF data is not
  stripped from them either.
- **A ticket link's token can appear in hosting request logs.** It is part of the
  ticket page's address and of a customer's download address (`?token=`). The
  database stores only its hash, the page sends no `Referer`, links expire and a
  member can revoke them. The upload token of a new ticket travels only in request
  bodies.
- **Pending customer files are capped per ticket, not per person.** A visitor has
  no identity, so at most 3 wait on a ticket and a fourth discards the oldest:
  whoever holds a link can push out another holder's unsent file.
- **A file can be left in Storage when a workspace is deleted.** Its rows are
  deleted first, so if Storage then fails, or an upload is still being stored at
  that moment, nothing is left to retry from. A failed removal is reported with
  the company's folder name (scope `workspace-files`); remove that folder of the
  `ticket-files` bucket by hand. Nobody can download such a file through the app.
- **Passwords are limited to 30 characters, at sign-in too.** `passwordValidator`
  caps passwords at 8 to 30 characters; this is the app's rule, not Supabase's. A
  long password-manager password cannot be set, and an account whose password is
  longer cannot sign in through the app. The cap is
  kept on purpose.
- **The framing rule of `/embed/` depends on the proxy.** `next.config.ts`
  leaves those paths without a `Content-Security-Policy` and without
  `X-Frame-Options`, so a way to reach the page around the proxy would let any
  site frame the public form. No other page is affected.
- **A response the proxy answers itself** (429 or 503 from rate limiting) has no
  Content-Security-Policy under `/embed/`. It is a line of plain text.
- **The CSP allows inline scripts** ([below](#content-security-policy)), so it
  limits where scripts and images can load from but would not stop an injected
  inline script.
- **The database does not check notification links.** The app does: see
  _Notification links_ under [built-in controls](#built-in-controls). SQL that
  calls `private.create_notification` can still store any `href`; the card shows
  no button for one that would leave the site, but other clients of the same
  table would need their own check.
- **`next build` copies `.env` into `.next/standalone/`.** `pnpm start` deletes
  that copy and the Docker build context excludes `.env`. If you copy the
  standalone folder to a server yourself, delete its `.env` first: it holds every
  secret, `DIRECT_URL` included.
- **Router prefetches count against the page limit.** Next.js removes the
  `next-router-prefetch` header before the proxy runs
  ([Rate limiting](../architecture/rate-limiting.md)). This is stricter than
  intended, and can return 429 to ordinary visitors when `RATE_LIMIT_MAX` is low.
- **Members of a company can read each other's profile row and picture**,
  including the email address. The team list needs it.
- **`enableSignUp` in `src/configs/auth-config.ts` is an app switch.** Supabase's
  `enable_signup` is what enforces it; set both.
- **The job secret is readable by database login roles while a request is
  queued**, and the job endpoint has no rate limit. Both are explained in
  [The scheduled job](#the-scheduled-job).
- **Redis is a hard dependency in production.** The limiters fail closed, so an
  Upstash outage returns 503 for pages and an error for actions. Change `FAIL_MODE`
  in `src/server/rate-limit/check.ts` if you prefer to fail open.

## Data retention

The database deletes settled mail after 30 days, notifications after 90 and
ticket links a year after they expired
([Retention](../architecture/database-security.md#retention)). Tickets,
messages and files are kept until their workspace is deleted.

## The scheduled job

Once a minute the database calls `POST /api/jobs/scheduled` (see
[Deployment](deployment.md#scheduled-work)). The route does four things: it
delivers outgoing mail that is due, under the per-company and daily caps,
announces response targets that have run out to the staff of the ticket's
company, forgets who had a ticket open, and removes uploads that will never be
sent. It takes no input, reads nothing for the caller and returns only counts.

### The job secret passes through a queue that database roles can read

`pg_net` writes each request to the table `net.http_request_queue`, URL and
headers included, and keeps it there until its worker has sent it. Supabase
documents that table as readable by every database role that can log in, and
a project owner cannot change those grants. `app_server` is a login role. So
anyone who can run SQL as `app_server`, which would take a SQL injection in the
app or a leaked `DATABASE_URL`, can read `Authorization: Bearer <job secret>`
while a request waits. Having no table privileges does not
help it here.

This is **not verified on a hosted project**: it rests on Supabase's
documentation, and the local tests use a stand-in queue table. It is on the
[hosted-project checks](deployment.md#check-on-a-hosted-project).

What the secret allows is small, which is why the design was kept: it can call
the one route, and the route only delivers mail that is already due. It cannot
send mail to an address of the caller's choosing, read data or change any. The
most an attacker gets is delivery run more often than once a minute, and that
is bounded by the 50 per company and 200 per 24 hours caps. Rotate it if it may
have leaked ([Deployment](deployment.md#scheduled-work)).

An alternative keeps the secret out of the queue: send a timestamp and an HMAC
of it (headers such as `x-timestamp` and `x-signature`), and have the route
reject a stale timestamp. Supabase's own guidance for this problem is of that
shape. It costs a small amount of code and a clock-skew window. Move to it if
the route ever does more than deliver mail that is due.

### The job endpoint has no rate limit

`/api/*` routes limit themselves, and this one does not, on purpose. A request
without the right secret costs one SHA-256 comparison and gets 401; the secret is
32 or more random characters, so it cannot be guessed. Counting requests in Redis
would add Redis traffic to a call the database makes 1,440 times a day, and would
not stop a flood anyway: that has to be stopped before it reaches the app. A
request with the secret does real work, but the caps above bound it.

## Content-Security-Policy

The CSP is a **static** header. `contentSecurityPolicy()` in
`src/server/content-security-policy.ts` builds it and `next.config.ts` sends it:

```
default-src 'self';
script-src 'self' 'unsafe-inline'            (+ 'unsafe-eval' in development)
style-src 'self' 'unsafe-inline'
img-src 'self' blob: data: https://*.googleusercontent.com https://avatars.githubusercontent.com
font-src 'self' data:
connect-src 'self'
object-src 'none'
base-uri 'self'
form-action 'self'
frame-ancestors 'none'
```

Why it is shaped like this:

- `'unsafe-inline'` for scripts: Next.js emits inline bootstrap scripts, and the
  policy is static (see below).
- `img-src` lists only the hosts of the OAuth providers' profile pictures (Google
  and GitHub). Uploaded avatars are same-origin (`/api/avatars`). A wildcard
  `https:` would let any user-supplied picture URL load from, and so reveal the
  viewer to, any server. Add a host when you enable another provider.
- `connect-src 'self'` with no Supabase origin: the browser never calls Supabase.
- Static, not nonce-based: a nonce must be generated per request, which forces
  every page to render dynamically. The layouts are written so that public pages
  can stay statically rendered, and a static header keeps that option open. Note
  that in the current build most pages are dynamic anyway (`pnpm build` lists `/`
  and the auth pages as dynamic, because they read the session on the server), so
  a nonce would cost less than it first appears. It is still a change to make
  deliberately.

### Framing the public form

`/embed/<slug>` is the public form for a company's own website. Its owner or an
admin lists up to 5 sites in the workspace settings, and the proxy sends the
policy above with `frame-ancestors` set to that list, or `'none'` when it is
empty. Every other path under `/embed/` gets `'none'`. `next.config.ts` matches
paths without regard to case, so the proxy does the same when it decides what is
under `/embed/`.

An entry is a bare origin: `https://`, a host name of letters, digits and
hyphens, and optionally a port. Zod and a database check both refuse anything
else, so no entry can add a source or a directive to the header.
`http://localhost` can be saved in development only; the database accepts it
everywhere. `X-Frame-Options` cannot name sites, so these pages do not send it.

Listing a site lets it show the form, which anyone can already open at
`/support/<slug>`. It gives the site no access to what is typed in the frame.
Every page around the frame must be allowed, so a listed site that is itself
framed by an unlisted one does not show the form.

A site with its own Content-Security-Policy needs the app's origin in
`script-src` (for `widget.js`) and `frame-src` (for the form). The script sets
its styles through `element.style`, so `style-src` needs nothing added.

Keys pressed inside the frame do not reach the site, so on Escape the embedded
form posts `helpdesk:close` to the page around it. The message is that fixed
text and nothing else, which is why it may be sent to any origin. `widget.js`
acts on it only when it comes from its own frame and the app's origin.

`/api/avatars/*` and `/api/attachments/*` get a stricter policy
(`default-src 'none'; sandbox`) from their own `headers()` entries in
`next.config.ts`. It has to live there: a header set
by the route handler is replaced by the site-wide one.

### Add a third-party origin

Analytics, error trackers, embeds and CDNs must be listed in the matching
directive in `src/server/content-security-policy.ts`, or the browser blocks them:

```ts
"connect-src 'self' https://o123.ingest.sentry.io",
"script-src 'self' 'unsafe-inline' https://plausible.io",
"img-src 'self' blob: data: https://*.googleusercontent.com https://avatars.githubusercontent.com https://images.example.com",
```

Check the browser console for CSP violations after adding any external resource.
The headers are read when the app is built, so rebuild after changing them.

### Tighten it

Follow the
[Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy):

1. **Nonces**: generate a nonce per request in `src/proxy.ts`, put it in the CSP
   (`script-src 'self' 'nonce-...' 'strict-dynamic'`) and drop `'unsafe-inline'`
   for scripts. Cost: every page is rendered per request (see the note above
   on how many already are).
2. **Subresource Integrity** (experimental in Next.js): a hash-based policy that
   keeps static rendering. Check its current status before relying on it.

The e2e smoke test asserts that the CSP contains `frame-ancestors 'none'`, so a
config change that drops the header is caught.

## HSTS

The header sets `max-age=63072000; includeSubDomains; preload`. Browsers that see
it refuse plain HTTP for your domain and **all its subdomains** for two years.
Make sure everything under the domain serves HTTPS before deploying, and read the
requirements before submitting the domain to the HSTS preload list.

## Client IP and proxies

The client IP decides three things: the rate-limit bucket, the address stored with
each session (shown on the sessions screen), and the address Supabase Auth
rate-limits (sent as `Sb-Forwarded-For`).

**Trust assumption.** The app trusts one header, chosen by you, and assumes that
only your proxy can set it. `CLIENT_IP_HEADER` names the header (default
`x-forwarded-for`). For `x-forwarded-for`, `TRUSTED_PROXY_HOPS` says how many
proxies append to it, and the client is that many entries from the **right**.
Without a proxy that you control in front of the app, the header is whatever the
client sent. Then a visitor can:

- pick their own rate-limit bucket on every request and so never be limited;
- choose the address Supabase Auth rate-limits, defeating its per-IP limits;
- write any IP into the sessions list.

The Next.js server fills in `x-forwarded-for` with the connection's address only
when a request has none. A value the client sends is kept as it is.

What the code does to limit the damage (`src/server/resolve-client-ip.ts`,
`src/server/supabase/auth-key.ts`):

- The chosen entry must be an IP address. Text that is not an IP cannot become a
  bucket of its own: it lands in the shared `anonymous` bucket.
- `Sb-Forwarded-For` is sent only if the value is a valid IP, and only together
  with the **secret** key (Supabase honours it for secret keys only, and only when
  it is enabled on the hosted project). With no valid IP the publishable key is
  used and no header is sent. Supabase rejects a secret key that arrives with a
  browser-like User-Agent, so the browser's User-Agent is never forwarded.
- If the header has fewer entries than `TRUSTED_PROXY_HOPS`, the left-most entry
  is used. That is client-controlled when a request did not pass through all your
  proxies.

What you must do: set `CLIENT_IP_HEADER` or `TRUSTED_PROXY_HOPS` to match your
proxy, make sure the app cannot be reached except through it, and test with
requests from two different IPs. Details and examples:
[Running behind a reverse proxy](deployment.md#running-behind-a-reverse-proxy).

The secret key is used with `Sb-Forwarded-For` for calls to `supabase.auth.*`
only. `createAuthClient` is documented as such in
`src/server/supabase/clients.ts`; never use it to read data or files.

## Production checklist

Before launch:

**Secrets and configuration**

- [ ] `SUPABASE_SECRET_KEY` is set only in the server's secret store: not in the
      image, a build argument, a `NEXT_PUBLIC_` variable, the repository or CI logs
- [ ] `SUPABASE_URL` is the hosted project, and both keys are the `sb_` keys of
      that project
- [ ] `JOB_SECRET` is set in Vercel and equals the Vault secret `job_secret`; `BREVO_API_KEY` and
      `EMAIL_FROM_ADDRESS` are set, with a sender verified in Brevo
- [ ] `NEXT_PUBLIC_APP_URL` uses the final `https` origin, and the image was built
      with it and with `NEXT_PUBLIC_APP_NAME`
- [ ] `NODE_ENV=production` (an env file passed with `--env-file` or compose
      `env_file` must not say `development`)
- [ ] No `.env` file committed to git or shipped in the image
- [ ] A hand-copied `.next/standalone` folder has no `.env` in it

**Database**

- [ ] `pnpm db:push` was applied from `--dry-run`-checked output, and the
      `app_server` password was set with `pnpm db:app-password`
- [ ] `DATABASE_URL` is the pooler string with the user `app_server.<project-ref>`,
      and TLS is verified (`DATABASE_CA_CERT` set)
- [ ] `DIRECT_URL` is not in the app's environment
- [ ] The Data API does not expose `app` or `private`
- [ ] Backups are on for your plan, and you have tried a restore

**Supabase Auth**

- [ ] Every setting in [the table](deployment.md#auth-settings-to-match) matches
      `supabase/config.jsonc`, in particular email confirmation, the 6-digit code
      with a 300 s expiry, double confirmation of email changes, and the redirect
      URL for `/auth/callback`
- [ ] Email templates show `{{ .Token }}`, and sending uses a provider whose limits
      you checked; SPF, DKIM and DMARC are set for the sending domain
- [ ] Sign-up is what you want: `enable_signup` in Supabase (and `enableSignUp` in
      `src/configs/auth-config.ts`)
- [ ] OAuth redirect URIs are registered for the production origin only
- [ ] The [hosted-project checks](deployment.md#check-on-a-hosted-project) all
      passed

**Network and proxy**

- [ ] HTTPS everywhere, including subdomains if HSTS `includeSubDomains` applies
- [ ] `CLIENT_IP_HEADER` points at a header **only your proxy** sets, or
      `TRUSTED_PROXY_HOPS` matches your real proxy count
- [ ] The app is reachable only through the proxy
- [ ] A request from a different IP is limited on its own, not in a shared
      `anonymous` bucket
- [ ] `Sb-Forwarded-For` is enabled on the project

**Rate limiting**

- [ ] `RATE_LIMIT_ENABLED` is on (default in production) with working Upstash
      credentials
- [ ] Limits are tuned (`RATE_LIMIT_*`, `AUTH_RATE_LIMIT_*`, `API_RATE_LIMIT_MAX`);
      the schema defaults are 5 per 60 s, which is too low for real use
- [ ] You decided on `FAIL_MODE` (`src/server/rate-limit/check.ts`) knowingly

**Accounts**

- [ ] `pnpm db:seed` was **not** run with the default password; no
      `dev@example.com` or `dev+agent@example.com` account exists
- [ ] You decided about the [known limits](#known-limits), in particular the
      30-character password cap and EXIF data in uploads

**Operations**

- [ ] Migrations run from one place before each deploy
- [ ] The minute job works: `net._http_response` shows 200, and a request to
      `/api/jobs/scheduled` without the secret returns 401
- [ ] `/api/health` is wired to your load balancer or orchestrator
- [ ] Logs are collected, and an error tracker is plugged into
      [`reportError`](observability.md#error-reporting)
- [ ] Dependabot PRs and the Trivy gate are being acted on
- [ ] Logos and icons in `public/` are replaced

## Hardening ideas beyond the template

- Nonce-based CSP (above).
- Multi-factor authentication or passkeys, and CAPTCHA on sign-in and sign-up
  (Supabase Auth offers them; the app does not wire them).
- Re-encode uploaded images, which also removes EXIF data.
- A database constraint on notification `href` values.
- An audit log for changes made by owners and admins.
- Per-IP limits at the edge (CDN or WAF) in addition to the app's limits.
- Pin and review GitHub Actions by SHA across the whole workflow.

## Supported versions

Only the latest commit on `main` receives security fixes (see `SECURITY.md`).
