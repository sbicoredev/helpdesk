# Database schema

Supabase Postgres, with the tables managed by Drizzle. Source of truth for the
columns: the `db-schema.ts` file of each feature under `src/features/*/server/`,
collected by `src/server/db/schema.ts`. Grants, policies, functions and
triggers are hand-written SQL in `supabase/migrations/`.

Column names are snake_case in SQL and camelCase in Drizzle. Timestamps are
`timestamp with time zone`. All tables are in the schema **`app`**, which is not
exposed by the Supabase Data API, and all have row level security enabled.

## Entity relationships

```
auth.users 1 ── 1 app.profiles 1 ──< app.notifications
auth.users 1 ──< app.session_devices   (keyed by the Auth session id)
app.profiles 1 ── 0..1 app.memberships >── 1 app.organizations
app.organizations 1 ──< app.invitations
app.organizations 1 ──< app.outbound_emails
app.invitations 1 ──< app.outbound_emails   (the mail about an invitation)
app.tickets 1 ──< app.outbound_emails       (the confirmation of a ticket)
app.tickets 1 ──< app.ticket_links
app.organizations 1 ──< app.tickets 1 ──< app.messages
app.organizations 1 ──< app.response_targets   (one row for each priority)
app.tickets 1 ──< app.ticket_viewers >── 1 app.profiles   (who has a ticket open)
app.tickets 1 ──< app.attachments >── 0..1 app.messages   (a file; pending until it has a message)
```

Supabase owns `auth.users`, `auth.sessions`, `auth.identities` and
`storage.*`; the app reads them only through `private.*` functions and policies.
Every foreign key to `auth.users` or `app.profiles` uses `ON DELETE CASCADE`, so
deleting a user removes their data.

## `app.profiles`

One row per `auth.users` row, created by the trigger `app_on_auth_user_created`.

| Column           | Type        | Notes                                                           |
| ---------------- | ----------- | --------------------------------------------------------------- |
| `id`             | uuid, PK    | FK to `auth.users.id`, cascade                                  |
| `email`          | text        | not null; mirrored from `auth.users`                            |
| `email_verified` | boolean     | not null, default `false`; mirrored                             |
| `name`           | text        | not null, default `''`; at most 100 characters                  |
| `avatar_path`    | text        | object in the private `avatars` bucket; must start with `<id>/` |
| `avatar_url`     | text        | picture from an OAuth provider; must start with `https://`      |
| `banned_until`   | timestamptz | mirrored from `auth.users.banned_until`                         |
| `created_at`     | timestamptz | not null, default now                                           |
| `updated_at`     | timestamptz | not null, default now, set on update                            |

Grants for `authenticated`: `select`, and `update (name, avatar_path, avatar_url,
updated_at)` only (no insert, no delete). Policies: a user reads and updates their
own row, and read the rows of the members of their own company; every policy
requires a live session.

## `app.session_devices`

Browser and IP captured at sign-in, for the sessions screen (Auth itself only sees
the server). No grants and no policies: only the `private` functions touch it.

| Column       | Type     | Notes                                    |
| ------------ | -------- | ---------------------------------------- |
| `session_id` | uuid, PK | the Auth session id                      |
| `user_id`    | uuid     | not null, FK to `auth.users.id`, cascade |
| `user_agent` | text     | truncated to 500 characters              |
| `ip`         | text     | truncated to 64 characters               |

## `app.notifications`

| Column       | Type        | Notes                                                             |
| ------------ | ----------- | ----------------------------------------------------------------- |
| `id`         | uuid, PK    | default `gen_random_uuid()`                                       |
| `user_id`    | uuid        | not null, FK to `app.profiles.id`, cascade                        |
| `title`      | text        | not null                                                          |
| `body`       | text        | not null                                                          |
| `status`     | text        | `unread` (default) or `read` (`notification_status_check`)        |
| `actions`    | jsonb       | nullable; array of `{ id, label, href, style? }` (see `types.ts`) |
| `created_at` | timestamptz | not null, default now                                             |

Index: `notification_user_id_created_at_idx` on `(user_id, created_at)`. Rows are
deleted after 90 days (see
[Retention](../architecture/database-security.md#retention)).
`authenticated` may `select`, `delete` and `update (status)` on their own rows,
and has no `insert` grant: notifications are created only by
`private.create_notification`, which only `app_server` (and the sign-up trigger)
can run.

## `app.organizations`

One company. Created and deleted only by `private.create_workspace` and
`private.delete_workspace`.

| Column               | Type        | Notes                                                                                                                      |
| -------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | uuid, PK    | default `gen_random_uuid()`                                                                                                |
| `name`               | text        | 2 to 60 characters; no link, control character or surrounding space (`organizations_name_*`)                               |
| `slug`               | text        | unique; lower case letters, digits and single hyphens, 3 to 40 characters                                                  |
| `created_at`         | timestamptz | not null, default now                                                                                                      |
| `next_ticket_number` | integer     | not null, default 1; the number the next ticket takes. Changed only by `private.submit_ticket`                             |
| `allowed_origins`    | text[]      | not null, default empty; up to 5 sites that may frame the public form, bare origins only (`organizations_allowed_origins`) |

## `app.memberships`

| Column            | Type        | Notes                                                                   |
| ----------------- | ----------- | ----------------------------------------------------------------------- |
| `user_id`         | uuid, PK    | FK to `app.profiles.id`, cascade; one row per user, so one company each |
| `organization_id` | uuid        | not null, FK to `app.organizations.id`, cascade; indexed                |
| `role`            | text        | `owner`, `admin` or `agent`; at most one `owner` per company            |
| `created_at`      | timestamptz | not null, default now                                                   |

## `app.invitations`

An offer to join a company, matched to the invitee's verified email address. No
token exists. Written only by `private.invite_member`, `revoke_invitation` and
`accept_invitation`; owner and admins can `select` their company's rows.

| Column            | Type        | Notes                                                                                  |
| ----------------- | ----------- | -------------------------------------------------------------------------------------- |
| `id`              | uuid, PK    | default `gen_random_uuid()`                                                            |
| `organization_id` | uuid        | not null, FK to `app.organizations.id`, cascade; indexed                               |
| `email`           | text        | lower case, trimmed, 3 to 254 characters (`invitations_email_format`)                  |
| `role`            | text        | `admin` or `agent` (`invitations_role_check`)                                          |
| `invited_by`      | uuid        | who sent it; their open invitations are revoked when they are removed or demoted       |
| `expires_at`      | timestamptz | not null, default now + 7 days                                                         |
| `accepted_at`     | timestamptz | set when the invitee joined                                                            |
| `revoked_at`      | timestamptz | set when taken back, or when the same address was invited again after this one ran out |
| `created_at`      | timestamptz | not null, default now                                                                  |

Only one invitation per company and address can be open (neither accepted nor
revoked): the partial unique index `invitations_open_email_idx`. A row cannot be
both accepted and revoked.

## `app.outbound_emails`

Mail waiting to go out. Written in the same transaction as the change that causes
it, so a change and its mail are never separated. No grants and no policies: the
server reaches it only through `private.claim_due_emails`, `mark_email_sent` and
`mark_email_failed`, which only `app_server` may run.

| Column            | Type        | Notes                                                                                                                          |
| ----------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`              | uuid, PK    | default `gen_random_uuid()`                                                                                                    |
| `organization_id` | uuid        | not null, FK to `app.organizations.id`, cascade; indexed                                                                       |
| `kind`            | text        | `invitation`, `ticket_confirmation`, `ticket_reply` or `link_renewal` (`outbound_emails_kind_check`)                           |
| `invitation_id`   | uuid        | FK to `app.invitations.id`, cascade; what an `invitation` mail is about                                                        |
| `ticket_id`       | uuid        | FK to `app.tickets.id`, cascade; required for every kind but `invitation` (`outbound_emails_ticket_check`)                     |
| `message_id`      | uuid        | FK to `app.messages.id`, cascade; the reply a `ticket_reply` mail announces, required for it (`outbound_emails_message_check`) |
| `recipient`       | text        | 3 to 254 characters; indexed with `created_at` for the per-address limit                                                       |
| `status`          | text        | `pending` (default), `sent` or `failed`                                                                                        |
| `attempts`        | integer     | not null, default 0; one more each time the mail is handed out                                                                 |
| `next_attempt_at` | timestamptz | not null, default now; the lease and the backoff in one: not due again before this time                                        |
| `sent_at`         | timestamptz | set when the provider accepted the mail                                                                                        |
| `last_error`      | text        | at most 200 characters: the provider's status and error code, never an address                                                 |
| `created_at`      | timestamptz | not null, default now                                                                                                          |

Partial indexes on `next_attempt_at` for pending mail and on `sent_at` for sent mail.
Sent and failed mail is deleted after 30 days
([Retention](../architecture/database-security.md#retention)).
How delivery works: [Email](../guides/email.md#mail-the-app-sends).

## `app.deleted_emails`

What the mail limits still need about mail deleted with its company, written by a
trigger on `outbound_emails` and removed after 24 hours. No grants and no
policies. Columns: `id` (the mail's), `organization_id`, `kind`, `recipient`,
`created_at` and `sent_at` (set if the mail had been handed out).

## `app.workspace_creations`

Who created a company in the last 24 hours, for the limit of 3 a day in
`private.create_workspace`. No grants and no policies. Columns: `id`, `user_id`
and `created_at`.

## `app.tickets`

One customer request. Customers have no account, so tickets are created only by
`private.submit_ticket`. Members of the company can `select` its rows and
`update` three columns: `status`, `priority` and `assignee_id`.

| Column            | Type        | Notes                                                                                                                                     |
| ----------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | uuid, PK    | default `gen_random_uuid()`                                                                                                               |
| `organization_id` | uuid        | not null, FK to `app.organizations.id`, cascade                                                                                           |
| `number`          | integer     | not null, greater than 0; unique per company (`tickets_organization_id_number_unique`)                                                    |
| `subject`         | text        | 1 to 150 characters, no control character or surrounding space (`tickets_subject_plain`)                                                  |
| `requester_name`  | text        | 1 to 100 characters, same rules (`tickets_requester_name_plain`)                                                                          |
| `requester_email` | text        | lower case, trimmed, 3 to 254 characters (`tickets_requester_email_format`); never verified                                               |
| `status`          | text        | `open` (default), `pending` or `resolved`                                                                                                 |
| `priority`        | text        | `low`, `normal` (default), `high` or `urgent`                                                                                             |
| `assignee_id`     | uuid        | FK to `app.profiles.id`, set null on delete; a member of the ticket's company (trigger), or null                                          |
| `created_at`      | timestamptz | not null, default now                                                                                                                     |
| `updated_at`      | timestamptz | not null, default now; latest activity, which the agent list sorts by. A new message, or a changed status, priority or assignee, moves it |

The columns below are the ticket's clocks. Nobody writes them directly: the
trigger `tickets_set_targets` (before insert and before an update of `status` or
`priority`) and `messages_record_first_response` keep them in step. See
[Response targets](#appresponse_targets) for how the targets are set.

| Column                              | Type        | Notes                                                                                                                                                      |
| ----------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `first_response_target_seconds`     | integer     | not null, greater than 0; the first-reply target of the company for this priority, copied on insert and when the priority changes                          |
| `resolution_target_seconds`         | integer     | not null, greater than 0; the same for the resolution target                                                                                               |
| `first_response_due_at`             | timestamptz | not null; `created_at` plus the first-reply target. The first-reply clock never pauses                                                                     |
| `first_responded_at`                | timestamptz | the time of the first public reply by staff; null until there is one                                                                                       |
| `resolution_due_at`                 | timestamptz | not null; `created_at` plus the resolution target plus `paused_seconds`                                                                                    |
| `resolved_at`                       | timestamptz | set when the status becomes `resolved`, cleared when it leaves it                                                                                          |
| `paused_since`                      | timestamptz | when the ticket last left `open`; null exactly while it is open (`tickets_pause_matches_status`). `pending` and `resolved` both pause the resolution clock |
| `paused_seconds`                    | integer     | not null, default 0; time spent away from `open` in earlier pauses. Added when the ticket opens again                                                      |
| `first_response_breach_notified_at` | timestamptz | set once, by `notify_missed_targets`, when staff were told the first-reply target ran out                                                                  |
| `resolution_breach_notified_at`     | timestamptz | set once, when staff were told the resolution target ran out                                                                                               |

Because the due times are always `created_at` plus the copied target plus the
waiting time, changing the company's targets does not move a ticket that already
exists; changing the ticket's priority copies the numbers for the new priority
and counts them from the time it was filed. A ticket whose first public reply
came after `first_response_due_at`, or whose `paused_since` (while it is paused)
or the current time (while it runs) is after `resolution_due_at`, has missed that
target. A ticket that is resolved without a reply counts as answered when it was
resolved.

`tickets_id_organization_id_unique` exists so that messages can reference a ticket
together with its company. Index `tickets_organization_id_updated_at_idx` on
`(organization_id, updated_at, id)` serves the list, read backwards.
Two partial indexes serve the scheduled job that looks for clocks still running
past their due time: `tickets_first_response_due_idx` (unanswered tickets not yet
announced) and `tickets_resolution_due_idx` (open tickets not yet announced).

For search, `search_vector` (tsvector) is generated from the subject and the
requester's name with the `simple` configuration and indexed by
`tickets_search_vector_idx` (GIN). `tickets_organization_id_requester_email_idx`
on `(organization_id, requester_email text_pattern_ops)` serves a search by the
start of an address. Nothing reads these columns directly:
`private.search_tickets` does, see
[Searching tickets](../architecture/database-security.md#searching-tickets).

## `app.messages`

A line in a ticket's conversation. Same access as `tickets`: members of the
company can `select`, nobody writes through a policy. Staff add messages with
`private.post_message` (with the ids of the caller's pending files), customers' first messages come from `private.submit_ticket`.

| Column            | Type        | Notes                                                                                                |
| ----------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `id`              | uuid, PK    | default `gen_random_uuid()`                                                                          |
| `ticket_id`       | uuid        | not null; with `organization_id` a composite FK to `app.tickets`, cascade                            |
| `organization_id` | uuid        | not null; the same company as the ticket, which the foreign key enforces                             |
| `author_type`     | text        | `customer` or `agent`                                                                                |
| `author_id`       | uuid        | FK to `app.profiles.id`, set null on delete; always null for a customer                              |
| `author_name`     | text        | 1 to 100 characters; kept when the author's account is gone                                          |
| `body`            | text        | 1 to 5000 characters, not only white space (`messages_body_length`)                                  |
| `is_internal`     | boolean     | not null, default `false`; a private note. Never true for a customer (`messages_customer_is_public`) |
| `created_at`      | timestamptz | not null, default now                                                                                |

Index `messages_ticket_id_created_at_idx` on `(ticket_id, created_at, id)`.
`search_vector` (tsvector) is generated from `body` with the `simple`
configuration and indexed by `messages_search_vector_idx` (GIN).

## `app.response_targets`

What a company promises for each priority, in minutes counted round the clock.
Every company has exactly four rows, one for each priority, from the moment it
exists: the trigger `organizations_add_response_targets` adds them with the
defaults below, and nobody adds or removes rows. Members of the company can
`select` their own rows, and its owner and admins can `update` the two minute
columns.

| Column                   | Type     | Notes                                                                                                                     |
| ------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `organization_id`        | uuid, PK | FK to `app.organizations.id`, cascade; with `priority` the primary key                                                    |
| `priority`               | text, PK | `low`, `normal`, `high` or `urgent`                                                                                       |
| `first_response_minutes` | integer  | 1 to 43200 (30 days) (`response_targets_first_response_range`)                                                            |
| `resolution_minutes`     | integer  | 1 to 43200 (`response_targets_resolution_range`); not before the first reply (`response_targets_first_before_resolution`) |

| Priority | First reply | Resolution |
| -------- | ----------- | ---------- |
| urgent   | 60 minutes  | 8 hours    |
| high     | 4 hours     | 24 hours   |
| normal   | 8 hours     | 72 hours   |
| low      | 24 hours    | 7 days     |

## `app.ticket_viewers`

Who has a ticket open right now. Each signed-in member writes their own row from
the presence route about every ten seconds while the ticket is open and visible,
and the scheduled job deletes rows nobody has refreshed for a minute. A row only
says that someone looked recently; nothing depends on it. Members of the company
can `select` its rows, `insert` a row for themselves and `update` their own.
Nobody deletes through the API: the job does. A trigger stamps `last_seen_at`
with the database's clock on every insert and update, so a caller cannot choose
it.

| Column            | Type        | Notes                                                                                                                  |
| ----------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `ticket_id`       | uuid, PK    | with `user_id` the primary key; with `organization_id` a foreign key to `app.tickets (id, organization_id)`, cascade   |
| `organization_id` | uuid        | not null; repeated from the ticket so policies need no join, and held equal to the ticket's company by the foreign key |
| `user_id`         | uuid, PK    | FK to `app.profiles.id`, cascade                                                                                       |
| `is_replying`     | boolean     | not null, default `false`: the member has started writing a reply to the customer. The only column a member may update |
| `last_seen_at`    | timestamptz | not null, default now; set to the time of the statement by the trigger `ticket_viewers_stamp` on every write           |

The primary key serves the read (one ticket's viewers). There is no other index:
the table holds a row for each member and ticket looked at in the last minute.

## `app.attachments`

A file on a ticket. The bytes are in the private `ticket-files` bucket; the row
says whose they are and where. Members of the company can `select` the rows that
are attached to a message; nothing else is granted, so every other change is a
`private` function. A row with no `message_id` is a pending upload: it is
invisible to everyone, and the scheduled job removes it once it is discarded or a
day old, and never in its first 10 minutes.

| Column            | Type        | Notes                                                                                                                                                               |
| ----------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | uuid, PK    | default `gen_random_uuid()`                                                                                                                                         |
| `organization_id` | uuid        | not null; with `ticket_id` a foreign key to `app.tickets (id, organization_id)`, cascade, so the row cannot pair a ticket with another company                      |
| `ticket_id`       | uuid        | not null; indexed                                                                                                                                                   |
| `message_id`      | uuid        | null while the upload is pending; with `ticket_id` a foreign key to `app.messages (id, ticket_id)`, cascade, so a file cannot belong to a message of another ticket |
| `uploader_id`     | uuid        | FK to `app.profiles.id`, set null: the agent who uploaded it; null for a customer                                                                                   |
| `object_path`     | text        | generated: `<organization_id>/<ticket_id>/<id>.<extension>`, the extension chosen from `mime_type`. The client's file name cannot reach it                          |
| `file_name`       | text        | not null, 1 to 255 characters, no surrounding spaces or control characters. Shown and used as the download name only                                                |
| `mime_type`       | text        | not null, one of `image/png`, `image/jpeg`, `image/webp`, `application/pdf`; taken from the file's own bytes                                                        |
| `size_bytes`      | integer     | not null, 1 to 4194304                                                                                                                                              |
| `created_at`      | timestamptz | not null, default now                                                                                                                                               |
| `discarded_at`    | timestamptz | set on a pending upload that is no longer wanted; a check refuses it on a row that has a message                                                                    |

`attachments_unattached_idx` covers only the rows without a message, which is
what the cleanup job scans.

## `app.ticket_links`

The private link in a ticket mail, and the short-lived link that lets the form
that has just filed a ticket attach files. No grants and no policies: the server
reaches it only through the `private` functions that take a token's hash, and
links are made only by `private.claim_due_emails` and the function that files a
ticket.

| Column       | Type        | Notes                                                                                                                                            |
| ------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`         | uuid, PK    | default `gen_random_uuid()`                                                                                                                      |
| `ticket_id`  | uuid        | not null, FK to `app.tickets.id`, cascade; indexed                                                                                               |
| `token_hash` | bytea       | not null, unique, 32 bytes: the SHA-256 of the token. The token is not kept                                                                      |
| `purpose`    | text        | not null, default `view`; `view` or `upload`                                                                                                     |
| `message_id` | uuid        | the message an `upload` link attaches to; set exactly when `purpose` is `upload`; FK with `ticket_id` to `app.messages (id, ticket_id)`, cascade |
| `expires_at` | timestamptz | not null, default 30 days from now (an upload link lasts 15 minutes)                                                                             |
| `revoked_at` | timestamptz | set when the link is withdrawn                                                                                                                   |
| `created_at` | timestamptz | not null, default now                                                                                                                            |

## Storage

Bucket `ticket-files`: private, 4 MiB, `image/png`, `image/jpeg`, `image/webp`,
`application/pdf`. Objects are named by `app.attachments.object_path`. There is
no policy on `storage.objects` for this bucket: only the server, with the secret
key, reads or writes it, and only after the database has authorized the request.

Bucket `avatars`: private, 2 MiB, `image/png`, `image/jpeg`, `image/webp`.
Objects are named `<user id>/<random uuid>.<ext>`. Policies on `storage.objects`: a user may read, upload and delete objects in their
own folder, and read the folders of the members of their own company; there is no
update policy. Details in [Database security](../architecture/database-security.md#storage).

## Functions and triggers (schema `private`)

Listed with who may call them in
[Database security](../architecture/database-security.md#the-private-functions).
Triggers on `auth.users`: `app_on_auth_user_created` (after insert; creates the
profile and a welcome notification) and `app_on_auth_user_updated` (after a change
to `email`, `email_confirmed_at` or `banned_until`; updates the mirrored columns).

## Migrations

| File                                               | Adds                                                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `20261212081617_tables.sql`                        | schema `app`; `profiles`, `session_devices`, `notifications`, `notification_preferences` (generated)                                             |
| `20261212081619_security.sql`                      | `app_server`, `private` functions, triggers, grants, RLS, avatar bucket and storage policies                                                     |
| `20261212090000_session_expiry.sql`                | `private.session_max_age()` (7 days), `expire_current_session()`, updated session functions                                                      |
| `20261214094216_drop_notification_preferences.sql` | drops `notification_preferences`, which nothing read                                                                                             |
| `20261215081557_workspace_tables.sql`              | `organizations` and `memberships` (generated)                                                                                                    |
| `20261215081603_workspace_security.sql`            | company functions, owner protection trigger, grants, RLS, and company-wide profile and avatar reads                                              |
| `20261215094332_outbound_emails.sql`               | `outbound_emails` (generated)                                                                                                                    |
| `20261215094349_email_outbox_security.sql`         | RLS on the outbox, `claim_due_emails`, `mark_email_sent`, `mark_email_failed`, grants to `app_server`                                            |
| `20261216024959_scheduled_work.sql`                | extensions `pg_net` and `pg_cron`, `private.run_scheduled_work()`, the `scheduled-work` schedule                                                 |
| `20261216031148_team_invitations.sql`              | `invitations`, `outbound_emails.invitation_id` and the indexes on them (generated)                                                               |
| `20261216054023_team_invitations_security.sql`     | RLS and the policy on `invitations`, the four invitation functions, `claim_due_emails` skips closed invitations                                  |
| `20261216061208_team_member_management.sql`        | `change_member_role` and `remove_member`                                                                                                         |
| `20261216072954_tickets_tables.sql`                | `tickets` and `messages` (generated)                                                                                                             |
| `20261216072955_tickets_security.sql`              | RLS, read grants and the company policies on `tickets` and `messages`                                                                            |
| `20261216074427_ticket_counter.sql`                | `organizations.next_ticket_number` (generated)                                                                                                   |
| `20261216074430_ticket_intake.sql`                 | `get_public_workspace` and `submit_ticket`, granted to `app_server`                                                                              |
| `20261216124221_ticket_links.sql`                  | `ticket_links`, `outbound_emails.ticket_id` and the `ticket_confirmation` kind (generated)                                                       |
| `20261216124224_ticket_links_security.sql`         | `issue_ticket_link`, `get_ticket_thread`, `claim_due_emails` with links, `submit_ticket` with its mail and limit                                 |
| `20261217044756_ticket_replies.sql`                | `post_message`, and the trigger that moves a ticket up when a message arrives                                                                    |
| `20261217050931_ticket_assignee.sql`               | `tickets.assignee_id` and its foreign key (generated)                                                                                            |
| `20261217050943_ticket_assignment_security.sql`    | the update grant and policy, the assignee check, activity on change, unassigning a member who leaves                                             |
| `20261217064441_ticket_reply_mail.sql`             | `outbound_emails.message_id` and the `ticket_reply` kind (generated)                                                                             |
| `20261217064448_ticket_reply_mail_security.sql`    | the trigger that queues a reply's mail, `claim_due_emails` with the author and text of a reply                                                   |
| `20261217064836_customer_replies.sql`              | `post_customer_reply`, granted to `app_server`                                                                                                   |
| `20261217070448_link_renewal_mail.sql`             | the `link_renewal` kind (generated)                                                                                                              |
| `20261217070451_ticket_link_controls.sql`          | `revoke_ticket_links`, `get_unusable_link` and `renew_ticket_link`                                                                               |
| `20261217082124_response_targets.sql`              | `response_targets` and the clock columns of `tickets` (generated, adjusted so old tickets can be filled in)                                      |
| `20261217082214_response_targets_security.sql`     | default targets for each company, the clock and first-reply triggers, the backfill, RLS and read policy                                          |
| `20261217084720_response_targets_editing.sql`      | the update grant on the two minute columns and the policy for the owner and admins                                                               |
| `20261218024003_missed_target_notices.sql`         | `notify_missed_targets`, granted to `app_server`                                                                                                 |
| `20261219161258_ticket_viewers.sql`                | `ticket_viewers` (generated)                                                                                                                     |
| `20261219161303_ticket_viewers_security.sql`       | the grants, policies and clock trigger on `ticket_viewers`, and `delete_stale_ticket_viewers`, granted to `app_server`                           |
| `20261221032334_ticket_search_index.sql`           | the generated `search_vector` columns, their GIN indexes and the requester address index (generated)                                             |
| `20261221032604_ticket_search.sql`                 | `search_tickets`, granted to `authenticated`                                                                                                     |
| `20261221034212_attachments_table.sql`             | `attachments` and the unique key on `messages` it points at (generated)                                                                          |
| `20261221034217_attachments_security.sql`          | the read policy on `attachments` and the `ticket-files` bucket                                                                                   |
| `20261221040334_attachment_uploads.sql`            | `reserve_attachment`, `discard_attachment` and `post_message` with the files of a reply                                                          |
| `20261221062355_ticket_link_purpose.sql`           | `ticket_links.purpose` and `message_id` with their constraints (generated)                                                                       |
| `20261221062356_customer_attachments.sql`          | the customer's reserve, discard, `attach_first_message_files` and `get_customer_attachment`; links that read are view links; files in the thread |
| `20261221063248_customer_first_files.sql`          | `issue_upload_link`; `submit_ticket` returns an upload token on request; `post_customer_reply` takes the files of a reply                        |
| `20261221065240_unused_uploads.sql`                | `claim_unused_attachments` and `delete_attachments`; `delete_workspace` returns the company's file paths                                         |
| `20261222092849_allowed_origins.sql`               | `organizations.allowed_origins` and its check (generated)                                                                                        |
| `20261222092856_allowed_origins_security.sql`      | the update grant on that column, the policy for the owner and admins, and `get_frame_origins`                                                    |
| `20261224054341_hot_path_indexes.sql`              | indexes on foreign keys that lacked one (generated)                                                                                              |
| `20261224054344_timeouts_and_retention.sql`        | time limits on `app_server`, `private.purge_old_data()`, the `purge-old-data` schedule                                                           |

See [Database and migrations](../guides/database-and-migrations.md) for how to add
more.
