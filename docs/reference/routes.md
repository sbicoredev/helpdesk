# Routes and endpoints

## Pages

| Path                            | Group         | Access    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------- | ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                             | `(site)`      | public    | short description with sign-up and sign-in links; the page calls `getCurrentSession()` on the server, the header (`useSessionUser`) fetches `/api/session`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/signin`                       | `(auth)`      | anonymous | signed-in users are redirected to `/dashboard`. Accepts `?callback-url=`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/signup`                       | `(auth)`      | anonymous | redirected away when signed in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/verify-email`                 | `(auth)`      | anonymous | needs the `sign-up-email` cookie, else redirects to `/signup`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/forgot-password`              | `(auth)`      | anonymous | redirected away when signed in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/reset-password`               | `(auth)`      | anonymous | needs the `email-otp` cookie, else redirects to `/signin`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/onboarding`                   | `(auth)`      | signed in | join a company you were invited to (listed when the verified address has open invitations) or create one. Members of a company are redirected to `/dashboard`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/support/<slug>`               | `(portal)`    | public    | the form a customer fills in to open a ticket, titled with the company's name. An unknown address is a real 404, so there is deliberately no `loading.tsx` above this group                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/embed/<slug>`                 | `(portal)`    | public    | the same form, for a frame on the company’s own website; not indexed. Only the sites listed in the workspace settings may frame it (see [Security](../operations/security.md#framing-the-public-form))                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/ticket/<token>`               | `(portal)`    | public    | conversation of one ticket, with a form to reply, opened with the private link from its mail. A link that has expired or was revoked shows an offer to email a new one to the address on the ticket, naming only the company; unknown and malformed links are a 404. Sent with `Referrer-Policy: no-referrer`, `Cache-Control: no-store` and `X-Robots-Tag: noindex`, and disallowed in `robots.txt`                                                                                                                                                                                                                                  |
| `/dashboard`                    | `(dashboard)` | member    | the queue: how many tickets are open, waiting for the customer, and unassigned (not resolved, and nobody has them), each linking to the matching filtered list. Signed-in users without a company are redirected to `/onboarding`                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/dashboard/tickets`            | `(dashboard)` | member    | the company's tickets, newest activity first, 25 to a page. `?page=` takes a positive whole number and anything else shows the first page. `?q=` searches: words in a subject, a requester's name or any message (private notes included), a ticket number (`42` or `#42`), or the start of a requester's address. Words are read like a web search (`"a phrase"`, `-excluded`, `or`), whole words only. Control characters and repeated spaces are removed and the text is cut at 100 characters; a blank value is ignored. A search combines with the filters and the order, and a new one returns to the first page. `?status=open |
| `/dashboard/tickets/<id>`       | `(dashboard)` | member    | one ticket with its whole conversation, private notes included and marked as such, the state of its first-reply and resolution targets, selectors to set its status, priority and assignee, each saved as soon as it is picked, and a button to revoke every link the customer has to it. An id that is not a UUID, or a ticket of another company, shows the 404 page                                                                                                                                                                                                                                                                |
| `/dashboard/notifications`      | `(dashboard)` | member    | full notification list                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/dashboard/team`               | `(dashboard)` | member    | the people in the company. Owner and admins invite, see and revoke invitations. The owner changes roles and removes members; admins remove agents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/dashboard/settings/account`   | `(dashboard)` | member    | profile, picture, email change, delete account                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/dashboard/settings/security`  | `(dashboard)` | member    | password, device sessions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/dashboard/settings/workspace` | `(dashboard)` | member    | company name, public page address; the owner and admins set the response targets of each priority and list the sites that may frame the form; the owner can delete the workspace                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Anonymous visitors requesting `/dashboard/**` are redirected by the proxy to
`/signin?callback-url=<original path and query>`. The original query string is
preserved as one encoded parameter. The proxy only checks that a verified token
exists; the dashboard layout then calls `requireMembership()` and every page calls
`requireSession()` or `requireMembership()`. These also confirm
in the database that the session is still alive, and `requireMembership()` sends
a user who has no company to `/onboarding`.

Route paths for the auth pages come from `AUTH_ROUTES` in
`src/shared/constants/auth.ts`. Post-action targets are in `AUTH_REDIRECT_PATHS`:

| Event                    | Redirect to       |
| ------------------------ | ----------------- |
| after sign-in            | `/dashboard`      |
| after sign-out           | `/signin`         |
| after sign-up            | `/verify-email`   |
| after email verified     | `/dashboard`      |
| after creating a company | `/dashboard`      |
| after requesting a reset | `/reset-password` |
| after password reset     | `/signin`         |

Sign-in and OAuth redirects honour a requested target only when it passes
`getSafeRedirectPath` (same-origin relative paths).

## Route handlers

| Method and path                     | Purpose                                                                                                                    | Limits                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `GET /api/health`                   | Liveness and readiness probe                                                                                               | none, by design                   |
| `GET /api/session`                  | The signed-in user (or `null`) for the header and nav (`useSessionUser`)                                                   | API limiter, per IP then per user |
| `GET /api/avatars/<uid>/<id>.<ext>` | Serves a private avatar if Storage RLS lets the caller read it                                                             | API limiter, per IP then per user |
| `GET /api/attachments/<id>`         | Sends a ticket's file, as a download, to a member of the company it belongs to, or with `?token=` to the ticket's customer | API limiter; see below            |
| `GET /auth/callback`                | OAuth return leg: exchanges the code for a session cookie                                                                  | proxy page limit                  |
| `POST /api/tickets/<id>/presence`   | Records that the signed-in member has a ticket open and answers who else does and when the ticket last changed             | presence limiter, per user        |
| `POST /api/jobs/scheduled`          | Delivers due mail, announces missed targets, forgets stale viewers and removes unused uploads; run every minute            | the job secret; no rate limit     |

### `GET /api/health`

Checks the database with `select 1` as `app_server`. One probe is shared per
instance for five seconds.

```json
// 200
{ "status": "ok", "timestamp": "2026-12-12T10:00:00.000Z" }
// 503
{ "status": "error", "timestamp": "2026-12-12T10:00:00.000Z" }
```

No error detail is returned. The route requires no authentication and is not
rate limited, so it stays reachable during startup and for container healthchecks.
It deliberately does not check Redis (the limiter fails closed on its own) or
Supabase.

### `GET /api/session`

Returns `{ "user": <AuthUser> | null }` with `Cache-Control: private, no-store`.
`AuthUser` is `id`, `name`, `email`, `image`, `role`, `banned`. It goes through
`getCurrentSession()`, so a revoked or expired session gets `null`.

### `GET /api/avatars/*`

Accepts only `<uuid>/<uuid>.(png|jpg|webp)`; anything else is 404. Anonymous
callers and callers the Storage policy does not allow get 404 (no distinction).
Responses carry the content type chosen from the extension, `nosniff`,
`Cache-Control: private, max-age=3600` and
`Content-Security-Policy: default-src 'none'; sandbox`. Users can read their own
folder and those of the members of their own company.

### `GET /api/attachments/<id>`

The id is the attachment's. The database decides first, under the caller's
policies: a signed-in member gets files attached to messages of their own
company, and nothing else. Anyone else, another company's file, a pending upload,
a file whose object is missing and an id that is not a uuid all get 404 and are
not told apart. The response is always a download: `Content-Disposition:
attachment` with the stored name (an ASCII fallback and an RFC 5987 `filename*`),
the stored content type, `nosniff`, `Cache-Control: private, no-store` and
`Content-Security-Policy: default-src 'none'; sandbox`, which comes from
`next.config.ts`.

With `?token=<the ticket link's token>` the route answers a customer instead,
without reading any session: the token is the only credential, so a signed-in
member who adds one gets what the link reaches and nothing else. The database
returns a file of a public message of a view link's own ticket; every other case
is the same 404. It is limited per IP address only, and the response has the same
headers as above. The token is then part of the request address, see
[Security](../operations/security.md#known-limits).

### `POST /api/tickets/<id>/presence`

The ticket page calls it about every ten seconds while its tab is visible (see
[Presence](../architecture/presence.md)). It needs a session and a company;
the body is `{ "isReplying": boolean }`. The call writes and carries the session
cookie, so it also needs an `Origin` header equal to the app's own origin
(`NEXT_PUBLIC_APP_URL`); the browser sends one on every POST.

| Answer | When                                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| 200    | `{ "viewers": [{ "userId", "name", "isReplying" }], "updatedAt": "<ISO 8601>" }`; the caller is not in the list  |
| 400    | the body is not JSON or has no boolean `isReplying`                                                              |
| 401    | no valid session                                                                                                 |
| 403    | the `Origin` is missing or another site's, or the user belongs to no company                                     |
| 404    | the id is not a ticket id, or no ticket of the caller's company has it (another company's ticket looks the same) |
| 429    | the member made more than 60 calls in a minute (`Retry-After` says when to try again)                            |
| 503    | the rate limiter's Redis is unreachable (fail closed)                                                            |

`viewers` lists colleagues who checked in during the last 30 seconds, by name, and
`updatedAt` is the ticket's latest activity (any message, status, priority or
assignee change), which the page compares with its own copy to know the
conversation has changed. Responses carry `Cache-Control: private, no-store`.

### `POST /api/jobs/scheduled`

Called by `pg_cron` through `pg_net` every minute (see
[Deployment](../operations/deployment.md#scheduled-work)). The only credential
is `Authorization: Bearer <JOB_SECRET>`; there is no session.

| Answer | When                                                                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 401    | the header is missing or wrong, or `JOB_SECRET` is not set. No body                                                                                                 |
| 200    | all four jobs ran: `{ "emails": { "claimed": 3, "sent": 3, "failed": 0 }, "targets": { "notified": 2 }, "viewers": { "removed": 4 }, "uploads": { "removed": 1 } }` |
| 500    | one of them threw (each failure is reported through `reportError`). `{ "error": "failed" }`. The others still ran                                                   |

The four jobs are independent: mail delivery (see [Email](../guides/email.md)) and
`private.notify_missed_targets()`, which tells staff about tickets whose first
reply or resolution has run out (see
[Database security](../architecture/database-security.md#response-targets-and-the-clocks-of-a-ticket)).
`notified` is the number of notifications made, so it is 0 on most runs. The third,
`private.delete_stale_ticket_viewers()`, deletes the rows that say who has a ticket
open once nobody has refreshed them for a minute; `removed` is how many it deleted.
The fourth removes up to 100 uploads that will never be on a message, their objects
first and then their rows (see
[Database security](../architecture/database-security.md#removing-files)).

Other methods return 405. Responses carry `Cache-Control: no-store`. The secret
is compared as two SHA-256 digests with `timingSafeEqual`
(`src/server/job-auth.ts`). The route is outside the proxy and is deliberately
not rate limited; why is in [Security](../operations/security.md#the-job-endpoint-has-no-rate-limit).

There is no `/api/auth/*`: the browser never calls Supabase Auth, and all auth
operations are Server Actions. See the [Server actions catalogue](server-actions.md).

## Metadata routes

| Path                    | Source                | Content                                                                          |
| ----------------------- | --------------------- | -------------------------------------------------------------------------------- |
| `/sitemap.xml`          | `src/app/sitemap.ts`  | `/`, `/signin`, `/signup`                                                        |
| `/robots.txt`           | `src/app/robots.ts`   | allows `/`, disallows `/dashboard`, `/onboarding` and `/api/`, links the sitemap |
| `/manifest.webmanifest` | `src/app/manifest.ts` | web app manifest from `siteConfig`                                               |

Add public pages to `PUBLIC_PATHS` in `sitemap.ts` for them to be indexed. The
e2e suite checks that every sitemap URL responds with a non-error status.

## Website widget (`/widget.js`)

`public/widget.js` is what a company pastes into its own pages. The workspace
settings show the tag:

```html
<script src="https://<app>/widget.js" data-workspace="<slug>" defer></script>
```

It adds a "Contact support" button in the bottom right corner, which opens
`/embed/<slug>` in a frame. The button or Escape closes it again, and what the
visitor has typed stays until they leave the page. The frame is created on the
first click, so a visitor who never opens it loads only the script. Keep
`defer`: the script adds the button to `document.body`, which must exist by
then. The site must also be listed for the form to show (see
[Security](../operations/security.md#framing-the-public-form)).

## Proxy behaviour (`src/proxy.ts`)

The proxy runs on every request except those starting with `api/`,
`_next/static`, `_next/image`, `favicon.ico`, `assets/`, `widget.js`,
`sitemap.xml`, `robots.txt`, `manifest`, `icon` or `.well-known`. For matching requests it:

1. resolves the client IP;
2. when rate limiting is on, counts the request: in the background bucket if it
   is a Server Action call or a browser prefetch, otherwise in the page bucket
   (429 with `Retry-After`, or 503 when the backend is down). Nothing is exempt;
3. refreshes the session with `getClaims()` (Server Components cannot set
   cookies) and copies the refreshed cookies, plus any cache headers Supabase
   returns, onto the response;
4. redirects visitors without a verified token from `/dashboard/**` to sign-in;
5. under `/embed/`, sets the `Content-Security-Policy`, with the company's
   allowed sites as `frame-ancestors`
   (`src/features/portal/server/embed-policy.ts`).

Signed-in users are redirected away from `/signin`, `/signup` and
`/forgot-password` by those pages, not by the proxy. The proxy never echoes
request headers back in the response.
