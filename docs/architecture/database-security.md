# Database security

The database is the authority on who may read or change what. The TypeScript
checks are a second layer, not the only one.

## Roles

| Role            | Used by                                           | Can do                                                                                                                                                                                                                                                                                                |
| --------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_server`    | The Next.js server (login role in `DATABASE_URL`) | Nothing on its own: `NOINHERIT`, no `BYPASSRLS`, no table privileges. May `set role authenticated`, and run `private.create_notification`, the three functions that hand out and settle mail, the one that announces missed response targets and the three that let a customer open and read a ticket |
| `authenticated` | `app_server` inside a transaction                 | What the grants and policies below allow, for the user in the JWT claims                                                                                                                                                                                                                              |
| `anon`          | Supabase Data API                                 | Nothing in schemas `app` or `private`                                                                                                                                                                                                                                                                 |
| `postgres`      | Migrations and the scripts that use `DIRECT_URL`  | Owner; never used by the running app                                                                                                                                                                                                                                                                  |

`withRls(claims, run)` opens a transaction, then runs
`set_config('request.jwt.claims', <claims>, true)` and
`set_config('role', 'authenticated', true)`. Both are transaction-local, so they
also work behind a transaction-mode pooler. A query that forgets to switch role
fails with "permission denied" instead of returning rows.

## Schemas

- `app`: the tables (`profiles`, `session_devices`, `notifications`,
  `organizations`, `memberships`, `invitations`, `outbound_emails`, `tickets`,
  `messages`, `ticket_links`, `response_targets`, `ticket_viewers`,
  `attachments`, `deleted_emails`, `workspace_creations`). See
  [Database schema](../reference/database-schema.md).
- `private`: `SECURITY DEFINER` functions. `EXECUTE` is revoked from `PUBLIC` and
  granted per role; every function pins `search_path = ''`.

Neither schema is in `api.schemas` in `supabase/config.jsonc` (only `public` and
`graphql_public`), so REST and GraphQL cannot reach them. Since 30 October 2026
Supabase also no longer grants Data API access to new tables automatically.
`config.jsonc` must never list `app` or `private`; a unit test checks this.

## Roles live in the database

A person's role is the `role` column of their `app.memberships` row (`owner`,
`admin` or `agent`, checked by a constraint). There is no site-wide
administrator. The role is never read from `user_metadata`, which users can write
themselves, and the sign-up trigger ignores anything in the metadata.

## Grants

- `authenticated` may `select` on `profiles`, and `update (name, avatar_path,
  avatar_url, updated_at)` only. It cannot write `email` or
  `banned_until`, and cannot insert or delete profiles.
- Notifications: `select`, `delete`, and `update (status)`. No insert.
- `session_devices`: no grants at all; functions only.
- Constraints add depth: an avatar path must start with the user's own id, an
  avatar URL must be `https`, names are at most 100 characters.

## Row Level Security

Every table has RLS enabled. `session_devices`, `outbound_emails`,
`deleted_emails` and `workspace_creations` have no policy and no grant: only
`private` functions touch them. Every other policy begins with
`private.current_session_is_active()` and then restricts rows to
`auth.uid()` (and, for profiles, the members of the caller's own company), or,
for companies, to the caller's own company. `session_devices` has no policy, so only the `private`
functions touch it.

## Companies

The policies on `organizations` and `memberships` are based on
`private.current_org_id()`, which is the company of the caller's membership and
is null for a dead session. The one column a user writes directly is
`organizations.allowed_origins`: its owner and admins hold an update grant and a
policy for it, and its check accepts bare origins only, because the values go
into a response header. `app_server` reads the list for the proxy through
`get_frame_origins`. Everything else goes through functions:

- `private.create_workspace(name, slug)` needs an active session and a verified
  email, and refuses a user who is already in a company. It creates the company
  and the owner's membership together. One account can create at most 3
  companies in 24 hours (`workspace_creations`, which outlives the company),
  because each company has its own mail allowance.
- `private.delete_workspace()` is for the owner only. Everything the company
  holds goes with it, and it returns where the company's files are stored (see
  [Removing files](#removing-files)).
- A user belongs to one company (`memberships.user_id` is the primary key) and a
  company has one owner (a partial unique index).
- A trigger refuses to delete an owner's membership while the company exists.
  Deleting an account cascades to its membership, so this is what stops an
  owner's account deletion from leaving a company without an owner.
- The company name may not contain a link, control characters or surrounding
  spaces, because it appears in email. The slug is lower case letters, digits and
  single hyphens.

### Invitations

An invitation is addressed to an email address, not carried by a token, so there
is nothing to leak or guess: it can only be taken by the account that owns that
address, and only while that address is verified.

- `private.invite_member(email, role)`: the owner invites admins and agents, an
  admin invites agents, an agent nobody. The invitation and its mail
  (`outbound_emails`) are written in one transaction. The address is lower-cased
  and trimmed. Inviting a member of your own company is refused; inviting someone
  who is in another company is not, so the answer never reveals who has an
  account where. An invitation that ran out is closed when the same address is
  invited again.
- Two limits keep the form from becoming a way to send mail to strangers: at
  most 20 open invitations per company, and at most 3 invitation mails to one
  address in 24 hours, counted over all companies. They are checked after the
  insert, which the exception then undoes, so a repeat invitation is reported as
  a repeat and a refused one leaves nothing behind. The company and then the
  address are locked before counting, so invitations sent at the same moment
  cannot all pass.
- An invitation records who sent it (`invited_by`). When that member is removed
  or demoted to agent, a trigger revokes what they sent and nobody has accepted.
  Without it, an admin could invite a second address of their own and come back.
- `private.revoke_invitation(id)`: whoever could have sent it, so the owner for
  any, an admin for agent invitations.
- `private.pending_invitations()` and `private.accept_invitation(id)`: for the
  signed-in user, with a verified address that matches, in no company yet. The
  membership and the closing of the invitation happen together; two people
  cannot take one invitation, and one person cannot take two companies.
- `app.invitations` has a `select` policy for the owner and admins of the
  company. Nobody can write it directly.
- `claim_due_emails` closes the mail of an invitation that was accepted, revoked
  or has run out, as failed with `invitation closed`, instead of sending it.

### Members

Once someone has joined, two functions change the membership. Both check the
caller's role themselves and only reach members of the caller's company.

- `private.change_member_role(user_id, role)`: the owner moves a member between
  admin and agent. The owner's own role cannot be changed.
- `private.remove_member(user_id)`: the owner removes anyone but themself, an
  admin removes agents. The removed person keeps their account. Without a
  membership every policy that depends on a company fails closed, and the
  dashboard sends them to onboarding.

Members can read each other's `profiles` row, which includes the email address,
and each other's pictures. Nobody can read a profile or picture from another
company.

## Tickets

`tickets` and `messages` have a `select` policy each, `organization_id =
private.current_org_id()`, so every member reads all of their company's tickets
and messages (private notes included) and a dead session reads none. Nobody
creates or deletes them directly: customers have no account, and nothing grants
`insert` or `delete` to `authenticated`. Messages are written by the functions
below, and the only thing a user may change on a ticket is described in
[Working a ticket](#working-a-ticket).

Constraints hold the data to its shape whoever writes it. A ticket's subject and
name are plain single-line text, its address is lower case and well formed, and
its number is unique per company. A message's company is the same as its
ticket's (a composite foreign key), a customer's message never carries an author
account and is never private, and a message is never empty or only white space.
Deleting a ticket deletes its messages, and deleting a company deletes both.

The agent list runs as the signed-in user, so the policy is what keeps it to one
company; its own `organization_id` filter is a second guard. It orders by
`updated_at desc, id desc`, which the `(organization_id, updated_at, id)` index
serves read backwards with no sort (checked in `016_ticket_list`).

The list can be narrowed by status and by assignee ("mine" is the caller's id,
which comes from the session and never from the address). "Unassigned" is one
definition in the repository, `assignee_id is null and status <> 'resolved'`: a
resolved ticket nobody has is finished, not waiting for someone. The list filter
and the dashboard count use that same predicate, so the number on the dashboard
is always the number of rows behind its link. The counts come from one
`count(*) filter (...)` query under `withRls`, so they too cover only the
caller's company.

### How staff write into a conversation

`post_message(ticket, body, internal, status, attachment ids)` is granted to `authenticated` and
is the only way a signed-in user adds a message. It has no parameter for the
author or the company: the author is the caller (`author_id` is their account,
`author_name` their profile name, or the first part of their address when the
name is empty) and the company is the ticket's, which must be the caller's own.
A ticket of another company, an unknown one, and one in a company the caller has
left all answer `P0002`; someone with no company or a dead session gets `42501`.
So an agent cannot write as a colleague or as the customer, and the direct
`insert` on `messages` stays refused.

A reply sets the ticket's status (`pending`, waiting for the customer, when none
is named). A private note leaves it alone, and naming a status for a note is an
error (`22023`). The message and the status change are one transaction, so a
message refused by the table constraints (empty, only white space, over 5000
characters) or a status that does not exist changes nothing.

`touch_ticket_on_message()` runs after every insert into `messages` and moves the
ticket's `updated_at` to the message's time, which is what the agent list sorts
by. It only ever moves it forward, and it does nothing for the first message of a
ticket, which shares the ticket's creation time. Because it is a trigger, a
message written by any route moves its ticket.

### How an agent puts files on a message

A file is stored before the message it belongs to exists, so it starts as a
pending `attachments` row (`message_id` null) that only its uploader has the id of.
Three steps, each a function granted to `authenticated` that checks the caller
itself and takes no company, author or path:

- `reserve_attachment(ticket, name, type, size)` checks that the ticket is the
  caller's company's, inserts the row and returns its id and the path to store the
  object at. The server stores the object only after this returns, so an object
  always has a row the cleanup can find. A person writes one message at a time,
  so at most 3 uploads wait per uploader and ticket: a fourth **discards the
  oldest** (sets `discarded_at`) instead of failing, so an abandoned composer never
  leaves someone unable to attach anything. The interface never allows a fourth, so
  only a scripted client or a second tab meets this rule; a message sent with an
  evicted id fails with "no longer available". An advisory lock keeps two uploads
  at once from both counting two.
- `discard_attachment(id)` only marks the caller's own pending row. Anything else
  (a colleague's file, one already sent, another company's, one that is not there)
  is left alone and answers the same, so the call says nothing about other
  people's files.
- `post_message` takes the ids. They must be the caller's own pending, not
  discarded uploads on that ticket, at most 3, and a name given twice counts once.
  It is all or nothing: if one is unavailable the message is not written
  (`P0002`, constraint `attachments_unavailable`), and more than three ids is
  refused (`54000`, constraint `messages_attachment_limit`). A note may carry
  files; they are as private as the note.

### The mail of a reply

`messages_queue_reply_email` runs after an insert into `messages` when the author
is staff and the message is not a private note, and queues a `ticket_reply` mail
(`outbound_emails.message_id` names the message). It is a trigger, not code in
`post_message`, so a reply written by any route has its mail, a reply that is
rolled back has none, and a private note or the customer's own message can never
queue one. The recipient is the ticket's `requester_email` when the reply is
written; nothing in the call can name another address.

The mail says that there is a reply and carries a link, never the reply or its
author's name. Anyone can sign up, create a company, file a ticket with someone
else's address and reply to it, so quoting the reply would let anyone send any
text from the app's sender.

### Working a ticket

Members may `update` three columns of `tickets`, `status`, `priority` and
`assignee_id`, and nothing else: the grant is per column, so the subject, the
requester, the number and the company stay as the customer filed them. The
`tickets_update` policy limits the rows to the caller's company, and a dead
session, whose company is null, changes nothing. The app saves with a plain
`update` under `withRls`, so there is no function to call and the policy and
the grant are the whole rule.

`tickets_check_assignee` runs before an insert, or an update of `assignee_id`,
that sets an assignee. The person must have a membership in the ticket's own
company, otherwise the statement fails with `23514` and constraint
`tickets_assignee_member`. It is a trigger and not a foreign key because the
rule spans two tables and the column must be cleared, not the whole row, when
the person leaves, which Drizzle cannot express. The check locks the membership
row with `for key share`. Without the lock a member could be removed between the
check and the commit, and the ticket would be left with an assignee who is no
longer in the company. With it, the removal waits for the assignment, and its
own trigger (below) then sees the ticket and clears it.

A change of status, priority or assignee is activity: `tickets_touch_on_change`
sets `updated_at` to now, so the ticket rises in the agent list as it does for a
message. It fires only when one of the three values differs, so saving what a
ticket already has is not activity.

`memberships_unassign_tickets` runs after a membership is deleted and sets
`assignee_id` to null on that person's tickets in that company. It covers both
ways a membership ends, removing the member and deleting their account, and the
person's messages stay under the name they were written with. The foreign key
from `assignee_id` to `profiles` is `on delete set null` as well, for a profile
that goes without its membership.

### Response targets and the clocks of a ticket

`response_targets` holds what a company promises for each priority. Members read
their own company's rows through `response_targets_select`, which fails closed
for a dead session like the others. Nobody inserts or deletes a row: the trigger
`organizations_add_response_targets` gives every company its four rows when the
company is inserted, by any route, and a ticket can therefore always find the
targets of its priority.

The owner and the admins may `update` two columns, `first_response_minutes` and
`resolution_minutes`, and nothing else: the priority and the company of a row
stay as created. `response_targets_update` limits the rows to the caller's company
and to the roles `owner` and `admin`, and its check repeats that, so for an
agent, a member of another company or a dead session the statement matches no row
and changes nothing, without an error. The app therefore treats "no row changed"
as refusal and writes all four rows in one transaction. The table's checks hold
the numbers to a range of one minute to 30 days and keep a first reply from being
due after the resolution, whoever writes them. Editing a target does not move any
ticket that already exists, because tickets copy the numbers.

A ticket's clocks are columns on the ticket, kept by triggers so that every route
that files, answers, resolves or reopens a ticket gets the same result.
`tickets_set_targets` runs before an insert and before an update of `status` or
`priority`, and does three things in a fixed order: it starts or ends the pause
(the resolution clock runs only while the ticket is `open`; leaving it records the
time, coming back adds the time away to `paused_seconds`), it copies the targets
of the new priority when there is one, and it sets both due times from `created_at`.
Doing it in one function means a statement that changes the status and the priority
together cannot leave a due time behind. A priority that does not exist finds no
targets and keeps the old numbers, so the table's own check refuses it as before.

The numbers are copied rather than read when needed, so a company changing its
targets does not rewrite its existing tickets. `messages_record_first_response`
sets `first_responded_at` on the first public message by staff; a private note and
anything the customer writes do not count. Neither trigger can be called: their
functions have no grants.

`notify_missed_targets()` is granted to `app_server` only and is what the
scheduled job runs. It looks for the clocks that are still running past their due
time, which are the tickets the agent list calls overdue: an unanswered ticket
whose first reply is due, and an open ticket whose resolution is due. It marks
each ticket (`first_response_breach_notified_at`, `resolution_breach_notified_at`)
in the very `update` that finds it, and notifies from the rows that `update`
returns, so a second run, or one at the same moment, finds nothing and a target
is announced once however often the job runs. The marking is not activity: it
does not move the ticket in the list. The assignee is told; a ticket nobody has
goes to the company's owner and admins. Changing a ticket's priority later can
make a target that was never announced overdue, and that one is announced, but
nothing is announced twice. A ticket answered or resolved late before the job
reaches it is not announced, since there is nothing left to act on, and one that
waits for the customer has stopped its resolution clock. The notification names
the ticket by number and subject and links to it; it carries nothing the customer
wrote.

### Who has a ticket open

`ticket_viewers` has one row for each member and ticket looked at in the last
minute. Members of a company `select` its rows. A member may `insert` a row for
themselves in their own company and `update` `is_replying` and `last_seen_at` on
their own row; the policies check the company and `auth.uid()` both ways, so a
colleague's row cannot be written, claimed or moved to another ticket (the
columns that name them have no `update` grant). Nobody can `delete`. The trigger
`ticket_viewers_stamp` sets `last_seen_at` to the time of the statement on every
insert and update, whatever the caller wrote, so a member cannot make themselves
look present for longer than they were, and refreshing a row is any update to it.
All three policies go through `current_org_id()` and fail closed for a dead
session.

The foreign key to the ticket includes the company, like the one on `messages`, so
a row cannot pair a ticket with another company even for a caller who knows a
ticket's id. Foreign key checks do not apply row level security, so a guessed
id of another company's ticket gives a violation of that key, the same one a
missing ticket gives. The route does not rely on this alone: it reads the ticket
under the caller's policies first and answers 404 for both.

The rows are advice for the next agent and gate nothing: they never block a reply
and are not read when a message is sent. `delete_stale_ticket_viewers()` is granted
to `app_server` only and is what the scheduled job runs. It deletes rows whose
`last_seen_at` is older than a minute, in every company, and returns how many it
removed. The presence route reads only the last 30 seconds, so the extra half
minute exists only so a slow poll is not deleted under the reader. Deleting an
account or a workspace removes its rows through the foreign keys; a member who is
removed from a company leaves no name behind, because the route joins to
`profiles` and a removed member's profile is no longer visible to the company.

### Searching tickets

`search_tickets(query)` is granted to `authenticated` and returns the ids of the
caller's tickets that match. A ticket matches when its subject, the requester's
name or any message (private notes too, since only staff search) contains the
words, when the query is its number (`42` or `#42`), or when the requester's
address starts with the query. Words are read with `websearch_to_tsquery`, so
`"a phrase"`, `-excluded` and `or` work and nothing a person types is a syntax
error. An empty query matches nothing; without that guard the address prefix
`''` would match every ticket.

It is a function and not a query on the tables for a reason worth knowing: the
text search operator `@@` is not leakproof, and Postgres refuses to let an
operator that is not leakproof drive an index on a table with Row Level
Security, because the index would apply it to rows the policy hides. A plain
`select ... where search_vector @@ ...` under `withRls` therefore reads every
row. Measured on 70,000 messages, a rare word took 13 ms that way and 0.04 ms
through the index. The function is `SECURITY DEFINER`, takes the company from
`current_org_id()` and filters every query on it, so it needs no policy to be
safe, and, like `post_message`, has no parameter that could name another
company. A caller without a company or with a dead session gets nothing; `anon`
cannot call it.

The three ways to match are separate queries joined by `union`, so each uses its
own index: the GIN indexes on `tickets.search_vector` and `messages.search_vector`
(both generated columns, so they cannot go stale), and
`tickets_organization_id_requester_email_idx`, a `text_pattern_ops` index that
serves `like 'prefix%'` under any collation. The number uses the unique index on
`(organization_id, number)`. The `simple` text search configuration does no
stemming and drops no stop words, so it treats every language alike; the price is
that a search matches whole words only, not "refun" for "refund".

### How a customer opens a ticket

A customer has no account, so there is no session to write a policy for.
`app_server` has no table privileges; the server instead runs two functions it
was granted by name. `get_public_workspace(slug)` returns the company name and
nothing else. `submit_ticket(slug, name, email, subject, message, wants_upload)`
stores a ticket and its first message. The last argument defaults to false; when
the form has files to send it is true, and the function returns the token of an
`upload` link for that message (otherwise null). It makes that link through
`issue_upload_link`, which is granted to nobody, so the server cannot mint one
for a ticket of its choosing.

The number is taken by updating `organizations.next_ticket_number`. The update
locks the company row until the transaction ends, so simultaneous submissions
take turns and numbers are consecutive with no gaps; a refused submission rolls
its number back with everything else. The limits on length and content are the
table constraints, so calling the function without the form's validation stores
nothing the form would refuse. The function trims the name and subject and
lower-cases the address, and queues the confirmation mail in the same
transaction. No user holds a grant on that column, and `app_server` has no grant
on the table.

The form could be used to send mail to a stranger's address, so
`submit_ticket` refuses a fourth confirmation to the same address within an hour
(error `54000`, constraint `tickets_recipient_limit`), whichever company it is
for. It checks before storing anything, under an advisory lock on the address, so
two requests at once cannot both pass.

### The ticket link

The link is the customer's credential. The token is 32 bytes from `pgcrypto`,
written as 43 URL-safe characters. `ticket_links` stores only its SHA-256, so a
copy of the database cannot be used to open a ticket, and the table has row level
security with no policy and no grant, even for `app_server`. A link lasts 30 days
and can be revoked (`revoked_at`), which a member does for a whole ticket at
once (see [Revoking and renewing links](#revoking-and-renewing-links)).

A link has a `purpose`. A `view` link is the one in a mail: it reads the thread,
replies, downloads files and, once it no longer works, asks for a new link. An
`upload` link is made for a few minutes when a ticket is filed, is bound to that
ticket's first message (`message_id`, which must belong to the link's ticket), and
can only put files on that message. Every function that reads or replies looks
at `view` links only (a check constraint keeps the two shapes apart: a message for
an `upload` link, none for a `view` link), so an upload token cannot read the
thread, reply or be renewed. See [A customer's files](#a-customers-files).

An `upload` link lasts 15 minutes. Its token is returned once, to the request
that filed the ticket, and only its hash is stored. Using it does not revoke it:
within those minutes the attach call can be repeated, and the three-file limit on
the message is what bounds it. `revoke_ticket_links` closes it with the others.

Only `claim_due_emails` can make a view link (`issue_ticket_link` has no grant), so the
server cannot mint links for tickets of its own choosing. The token is made at the
moment the mail is handed out, because the mail is the only place it is written.

`get_ticket_thread(hash)` returns the company name, the ticket's number, subject,
status and time, and its messages that are not private notes, each with author,
text, time and files (name, type, size and the file's id, which the page needs to
offer a download). It never returns the requester's address, a storage path or
the id of a person or message. An unknown,
expired or revoked link gives the same answer, null. The server hashes the token
before it asks, and refuses anything that is not 43 URL-safe characters without
asking at all.

### How a customer replies

`post_customer_reply(hash, body, attachment_ids)` is the only way a customer adds
to a ticket, and it takes nothing but the link, the text and the ids of files
already stored for it (none by default). The ticket, the company
and the author all come from the link: the author is the name the customer gave
when they filed the request, the message is public and has no `author_id`, and a
customer cannot write a note, pick a status or name another ticket.

An unknown, expired or revoked link raises `P0002`, the same answer for all
three, as with `get_ticket_thread`. The length of the text is the table's
constraint (`messages_body_length`), so a request that skips the form's
validation stores nothing the form would refuse. The function locks the ticket
row until the end of the transaction, so a reply and an agent's change of
assignee or status take turns. It then adds the message, sets the status to
`open` when it was `pending` or `resolved`, and, when the ticket has an
assignee, creates an in-app notification for them with a link to the ticket. An
unassigned ticket notifies nobody; it already shows in the unassigned count.

The files must be pending, undiscarded customer uploads of that ticket, at most
3, and a name given twice counts once. As with `post_message` it is all or
nothing, with the same error codes: a refused reply writes no message, attaches
nothing and leaves the status alone.

The server limits replies per IP address and per link (see
[Rate limiting](rate-limiting.md)), because the database cannot tell a customer
from someone who found the link.

### A customer's files

A customer's files follow the agent's three steps (see
[How an agent puts files on a message](#how-an-agent-puts-files-on-a-message)),
with the link in place of a session. All four functions are granted to
`app_server` only, take the token's hash and nothing that names a company,
ticket or path, and answer `P0002` for a link that is unknown, expired or
revoked:

- `reserve_customer_attachment(hash, name, type, size)` works with a link of
  either purpose, inserts a pending row on the link's ticket (no uploader) and
  returns its id and path. Pending customer rows are counted per ticket, not per
  person (a visitor has no identity), and at most 3 wait: a fourth discards the
  oldest. Agents' pending rows and other tickets' are never touched.
- `discard_customer_attachment(hash, id)` marks a pending customer row of the
  link's ticket; anything else is left alone and answers the same.
- `attach_first_message_files(hash, ids)` works with an `upload` link only and
  puts up to 3 of the ticket's pending, undiscarded customer rows on the message
  the link is bound to, all or none (`P0002`, constraint `attachments_unavailable`;
  `54000`, constraint `messages_attachment_limit`). A file already on that message
  counts as available, so a request lost on the way back can be repeated.
- `get_customer_attachment(hash, id)` works with a `view` link only and returns
  the path, name and type of a file on a public message of the link's own ticket.
  A private note's file, a pending file, another ticket's or another company's, an
  upload link, and a link that no longer works all return no row.

A file's id is not a secret that protects it: every check above also tests the
link's ticket, so knowing another ticket's file id gets nothing.

On the ticket page the reply form reserves through the view link and names the
files in `post_customer_reply`. A new request is filed first, because there is no
ticket to hang a file on before that: the form asks for an upload link, sends one
file per request and then calls `attach_first_message_files` once. The ticket
stands whatever happens to the files, and the form names those that did not
arrive.

### Revoking and renewing links

`revoke_ticket_links(ticket)` is called by a signed-in member, whatever their
role, because it only closes doors. Like `post_message` it checks the caller
itself: `42501` for someone without a company or with a dead session, `P0002` for
a ticket that is unknown or belongs to another company. It sets `revoked_at` on
every link of the ticket that is not revoked yet; a link revoked earlier keeps
its time, and expired links are revoked too.

A visitor with a link that has expired or was revoked would otherwise be stuck
on a 404. `get_unusable_link(hash)` tells the page that the link did exist, by
returning the company's name and nothing else (no subject, number or address); a
link that works, or that nobody made, gives null and the page is a 404.
`renew_ticket_link(hash)` then queues a `link_renewal` mail. It works only for a
link that no longer works and takes nothing else: the mail goes to the address
the ticket already has, so the visitor cannot choose where it goes. A link that
works, or an unknown one, raises `P0002`, which the server answers like a success
so that asking cannot tell them apart. It refuses a fourth renewal for one ticket
within an hour (`54000`, constraint `ticket_link_renewal_limit`), checked before
anything is stored and under an advisory lock on the ticket so two requests at
once cannot both pass.

Two consequences are deliberate. A revoked link can be renewed: revoking closes
the links that exist, it does not cut the customer off, and the new link goes
only to the ticket's own address. And a reply or renewal mail that is still
waiting when the links are revoked gets a fresh link when it is handed out,
because the link is made at that moment; revoking does not cancel mail.

### Removing files

The database says which objects may go; the server removes them with the secret
key. Two cases lead there.

A pending upload is unused once it is discarded, or 24 hours after it was made
without being sent. Every minute the scheduled job takes up to 100:

- `claim_unused_attachments(limit)` marks them discarded and returns their ids
  and paths. From then on nothing can attach them: every attach asks for an
  undiscarded row, and the `attachments_discarded_unattached` check refuses a
  message on a discarded one. Rows another transaction holds are skipped.
- The server removes the objects, and only then calls
  `delete_attachments(ids)`, which deletes rows that are discarded and on no
  message. If Storage fails, the rows stay and are claimed again.

A row is left for its first 10 minutes even when discarded, because the upload
that made it may still be storing its object.

`delete_workspace()` returns the paths of every file of the company, pending ones
included, which the owner cannot read through the policy. It locks the company
and its tickets first, so no file is added between reading the paths and deleting
the rows. The server removes the objects after the deletion has committed, up to
1000 a request.

## The private functions

| Function                                                  | Callable by            | Purpose                                                                                                  |
| --------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `current_session_is_active()`                             | authenticated          | The gate used by every policy                                                                            |
| `current_org_id()`, `current_org_role()`                  | authenticated          | The caller's company and role; null without an active session                                            |
| `create_workspace(text, text)`, `delete_workspace()`      | authenticated          | Create a company as its owner; delete it (owner only) and return its file paths                          |
| `protect_workspace_owner()`                               | trigger only           | Refuses to delete an owner's membership while the company exists                                         |
| `invite_member(text, text)`, `revoke_invitation(uuid)`    | authenticated          | Invite by email and take an invitation back; the role rules are inside                                   |
| `pending_invitations()`, `accept_invitation(uuid)`        | authenticated          | The caller's own invitations, and joining the company of one of them                                     |
| `change_member_role(uuid, text)`, `remove_member(uuid)`   | authenticated          | Change a member's role and remove a member; the role rules are inside                                    |
| `list_my_sessions()`, `revoke_my_session(uuid)`           | authenticated          | The caller's own sessions                                                                                |
| `record_session_device(text, text)`                       | authenticated          | Upsert device info; purges the caller's expired sessions                                                 |
| `expire_current_session()`                                | authenticated          | Deletes the caller's own session if it is past the lifetime                                              |
| `create_notification(...)`                                | `app_server` only      | Server-side notification creation                                                                        |
| `claim_due_emails(integer)`                               | `app_server` only      | Hands out mail that is due, with its link, under the caps                                                |
| `mark_email_sent(uuid)`, `mark_email_failed(uuid, text)`  | `app_server` only      | Settle a mail that was handed out                                                                        |
| `get_public_workspace(text)`                              | `app_server` only      | The name of the company behind a public page address                                                     |
| `get_frame_origins(text)`                                 | `app_server` only      | The sites that may frame the form of a public page address, or null                                      |
| `submit_ticket(text, text, text, text, text, boolean)`    | `app_server` only      | Numbers and stores a customer's ticket and first message, queues its mail, returns any upload token      |
| `get_ticket_thread(bytea)`                                | `app_server` only      | The public conversation, with its files, behind a view link, or null                                     |
| `reserve_customer_attachment(bytea, text, text, integer)` | `app_server` only      | A pending file row on the link's ticket; the oldest of more than three gives way                         |
| `discard_customer_attachment(bytea, uuid)`                | `app_server` only      | Gives up a pending customer file of the link's ticket                                                    |
| `attach_first_message_files(bytea, uuid[])`               | `app_server` only      | Puts the pending files on the first message of a new ticket, through an upload link                      |
| `get_customer_attachment(bytea, uuid)`                    | `app_server` only      | Path, name and type of a file on a public message of the view link's ticket                              |
| `post_customer_reply(bytea, text, uuid[])`                | `app_server` only      | A customer's reply and its files through a view link; reopens the ticket, tells the assignee             |
| `get_unusable_link(bytea)`                                | `app_server` only      | The company's name for a link that expired or was revoked, else null                                     |
| `renew_ticket_link(bytea)`                                | `app_server` only      | Queues a new link to the ticket's own address for a link that no longer works                            |
| `revoke_ticket_links(uuid)`                               | authenticated          | Revokes every link of a ticket of the caller's company                                                   |
| `post_message(uuid, text, boolean, text, uuid[])`         | authenticated          | A reply or private note as the caller, in a ticket of their company, with their own pending files        |
| `reserve_attachment(uuid, text, text, integer)`           | authenticated          | A pending file row for a ticket of the caller's company; the oldest of more than three pending gives way |
| `discard_attachment(uuid)`                                | authenticated          | Gives up the caller's own pending file; anything else is left alone                                      |
| `search_tickets(text)`                                    | authenticated          | The ids of the caller's company's tickets that match words, a number or an address                       |
| `queue_reply_email()`                                     | trigger only           | Queues the customer's mail for a public reply by staff                                                   |
| `touch_ticket_on_message()`                               | trigger only           | Moves a ticket up the agent list when a message arrives                                                  |
| `check_ticket_assignee()`                                 | trigger only           | Refuses an assignee who is not in the ticket's company, holding their row                                |
| `touch_ticket_on_change()`                                | trigger only           | Moves a ticket up the agent list when its status, priority or assignee change                            |
| `unassign_departing_member()`                             | trigger only           | Takes a member's tickets off them when their membership ends                                             |
| `default_response_targets()`                              | definer functions only | The four default targets a new company starts with                                                       |
| `add_default_response_targets()`                          | trigger only           | Gives a new company its four response targets                                                            |
| `set_ticket_targets()`                                    | trigger only           | Pauses and resumes the resolution clock, copies targets, sets the due times                              |
| `record_first_response()`                                 | trigger only           | Records the first public reply by staff on its ticket                                                    |
| `notify_missed_targets()`                                 | `app_server` only      | Announces targets that ran out, once each, to the assignee or the owner and admins                       |
| `claim_unused_attachments(integer)`                       | `app_server` only      | Marks pending uploads nobody will send and returns their object paths                                    |
| `delete_attachments(uuid[])`                              | `app_server` only      | Deletes claimed rows whose objects have been removed; never one on a message                             |
| `delete_stale_ticket_viewers()`                           | `app_server` only      | Deletes viewer rows nobody has refreshed for a minute                                                    |
| `stamp_ticket_viewer()`                                   | trigger only           | Sets a viewer row's time to the database's clock on every write                                          |
| `issue_ticket_link(uuid)`                                 | nobody                 | Makes a link token; called only by `claim_due_emails`                                                    |
| `issue_upload_link(uuid, uuid)`                           | nobody                 | Makes a 15-minute upload token for a new ticket's first message; called only by `submit_ticket`          |
| `run_scheduled_work()`                                    | the schedule only      | Every minute: asks `pg_net` to call the job route, if Vault holds both secrets                           |
| `handle_new_user()`, `handle_user_updated()`              | triggers only          | Keep `profiles` in step with `auth.users`                                                                |
| `session_max_age()`                                       | definer functions only | The lifetime limit                                                                                       |

## Mail

`private.claim_due_emails(limit)` takes pending mail whose `next_attempt_at` has
passed, `for update skip locked`, adds one to `attempts` and moves
`next_attempt_at` forward by 2^`attempts` minutes (2, 4, 8, 16, 32). That one
update is the lease and the backoff: a mail being sent is not due, and a mail
that failed comes back later each time. `mark_email_failed` gives up after the
fifth attempt, and a fifth attempt that never reports back is closed as failed
the next time mail is handed out.

Two caps leave room in the provider's daily quota for sign-in mail: 50 per
company and 200 in total per rolling 24 hours. A mail counts from the moment it
is handed out (delivered, being sent, or waiting for its retry), and still
counts after its company is deleted: a trigger copies what the limits need into
`deleted_emails` for 24 hours, and every limit reads the view
`private.mail_history`, which is both tables. Calls take an
advisory lock, so two overlapping runs cannot both read the same unused quota.

Delivery is **at least once**. If the server dies after the provider accepted a
message and before `mark_email_sent`, the lease runs out and the message is sent
again. Rare, accepted, and not worth the cost of preventing.

## Scheduled work

`private.run_scheduled_work()` is what `pg_cron` runs every minute, as the role
that scheduled it (`postgres`); nobody else can execute it. It reads the Vault
secrets `app_url` and `job_secret` and, only if both exist, makes `pg_net` send
`POST <app_url>/api/jobs/scheduled` with `Authorization: Bearer <job_secret>`
and a 10 second timeout. Without them it returns at once, so a local stack and CI
do nothing. The function is `SECURITY DEFINER` with `search_path = ''` like the
others, because it has to read `vault.decrypted_secrets`.

It never touches the outbox itself: the app does that when the request arrives,
through the three mail functions above. The same request makes the app run
`notify_missed_targets()` (see
[Response targets](#response-targets-and-the-clocks-of-a-ticket)) and
`delete_stale_ticket_viewers()` (see [Who has a ticket open](#who-has-a-ticket-open)),
and removes unused uploads (see [Removing files](#removing-files)). If the app is down the request fails and
the next minute tries again. The schedule is named `scheduled-work`; scheduling
under an existing name replaces the job.

`pg_net` keeps a request in a queue table until its worker sends it, headers
included, and Supabase documents that table as readable by every role that can
log in. What follows from that for the secret:
[Security](../operations/security.md#the-job-secret-passes-through-a-queue-that-database-roles-can-read).

## Retention

`private.purge_old_data()` is run by `pg_cron` at 03:17 UTC each day, under the
name `purge-old-data`, as `postgres`; nobody else can execute it. It needs no
Vault secrets and does not go through the app. It deletes:

- sent and failed mail 30 days after it was sent, or queued if it never was.
  Pending mail stays;
- notifications 90 days old, read or not;
- ticket links a year after they expired. Until then an old link can still ask
  for a new one; afterwards it is an unknown link;
- the rows of `deleted_emails` and `workspace_creations` that no limit can still
  count.

To change a period, replace the function in a new migration.

## Time limits

The login role `app_server` cuts off a statement after 15 seconds
(`statement_timeout`) and a transaction left idle after 30
(`idle_in_transaction_session_timeout`). They are set on the login role because
`SET ROLE authenticated` does not pick up the settings of the role switched to.
The pool in `src/server/db/client.ts` gives up after 10 seconds without a
connection.

## Session lifetime

Supabase sessions do not expire by default, and the time-box setting is a
paid-plan feature whose expired rows can outlive the limit. So the database
enforces it: `private.current_session_is_active()` requires
`auth.sessions.created_at` to be younger than `private.session_max_age()`
(7 days). Because every RLS policy, storage policy and company function uses it,
one function covers them all.

- `getCurrentSession` calls `private.expire_current_session()` when the profile
  read comes back empty, which deletes an expired session row so its refresh
  token stops working.
- `record_session_device` purges the user's expired sessions at sign-in.
- `supabase/config.jsonc` sets `auth.sessions.timebox = "168h"` to match (hosted
  projects: Pro plan or above). A unit test keeps the two numbers equal.

**Trade-off: absolute versus sliding.** This is an _absolute_ limit: everyone is
signed out 7 days after signing in, even if active every day. A _sliding_
window (sign out after 7 days of inactivity) is friendlier and is closer to what
the pre-port app did according to its old docs (7 days, refreshed at most once a
day). It would use `auth.sessions.refreshed_at` and/or Supabase's
`inactivity_timeout` (Pro and above). Whether `refreshed_at` is updated reliably
by the Auth server has **not been verified**, so the absolute limit was chosen
because it cannot fail open. To switch, change `current_session_is_active()` and
`expire_current_session()` in a new migration.

## Storage

Bucket `ticket-files` is private, limited to 4 MiB and PNG, JPEG, WebP or PDF.
It has no policy for any role, so `anon` and `authenticated` can neither list,
read nor write it; the server uses the secret key, which bypasses Row Level
Security, and so must never ask Storage for a path it did not take from a row the
database let the caller read. Objects are named `<company>/<ticket>/<id>.<ext>`;
`attachments.object_path` is generated from the row, so the client's file name
cannot reach the path.

Staff read `attachments` through a policy on `current_org_id()` that also
requires a message, so a pending upload is visible to nobody. The foreign keys
carry the company and the ticket: a file cannot name another company's ticket or
a message of another ticket. No role can write the table.

Bucket `avatars` is private, limited to 2 MiB and PNG, JPEG or WebP. Objects are
named `<user id>/<random>.<ext>`. Policies on `storage.objects`: select in your
own folder (and the folders of members of your company),
insert and delete in your own folder, no
update, all requiring an active session; no policy applies to `anon`. Uploads
run as the signed-in user, so these policies apply to them.

## Triggers

`app_on_auth_user_created` creates the profile (name from metadata or the email
prefix, `avatar_url` only if `https`) and a welcome
notification; a failure in the notification never blocks sign-up.
`app_on_auth_user_updated` mirrors email, verification and ban state.

## Tests

`supabase/tests/database/*.test.sql` (pgTAP, `pnpm db:test`) covers: grants and
role attributes, profile RLS and column grants, revoked, banned
and expired sessions, company isolation (rows, profiles and pictures of two
companies), creating and deleting a company,
the list of sites that may frame a form (who may edit it, what it may hold),
`app_server` without a role switch, invitations (who may invite and revoke, the limits, who may accept, mail of closed invitations), changing roles and removing members, the mail outbox (leases, backoff, caps, who may call what), who has a ticket open (own rows only, company isolation, the cleanup), searching tickets (words, numbers, addresses, company isolation, the indexes), files on tickets (the bucket, pending uploads and their limit, attaching, who may download what, link purposes, a new ticket's upload link and a customer's reply with files), removing files (what the cleanup may take, what a deleted company names), the scheduled-work function and its schedule, avatar storage policies, notifications,
session functions and the auth triggers. Each file is a transaction
that rolls back.

They have so far been run against **stand-in** `auth` and `storage` schemas on
Postgres 16, not the real Supabase ones. Run `pnpm db:test` against the local
stack, and see [Deployment](../operations/deployment.md#check-on-a-hosted-project)
for what only a hosted project can confirm.
