# Presence

Presence tells an agent who else has the same ticket open, and whether they have
started a reply, so two agents do not answer the same customer. It is advice:
nothing blocks a reply, and nothing reads it when a message is sent.

## How it works

An open ticket calls `POST /api/tickets/<id>/presence` about every ten seconds
([route reference](../reference/routes.md#post-apiticketsidpresence)). One call
does three things in one transaction, as the signed-in member (`withRls`):

1. reads the ticket's `updated_at`; if no ticket of the caller's company has the
   id, it stops and the route answers 404, so nothing is written for another
   company's ticket;
2. upserts the caller's row in `app.ticket_viewers` with `is_replying` as sent;
3. reads the other members' rows for that ticket seen within the last 30 seconds.

The answer is the colleagues (name and `isReplying`, never the caller) and the
ticket's `updated_at`. A page that sees a newer `updated_at` than the one it
rendered knows the conversation changed.

The table, its policies and the clock trigger are described in
[Database security](database-security.md#who-has-a-ticket-open). The scheduled
job deletes rows nobody has refreshed for a minute, so the table holds only
tickets being looked at now. The row of someone who closes the tab stays for up
to 30 seconds more: nothing tells the server the tab has gone, and a call from a
closing page is not reliable enough to depend on.

## What the ticket page does

The ticket page wraps its conversation, composer and link button in
`TicketPresence` (`src/features/presence/components/ticket-presence.tsx`). It
holds whether this member is replying and runs one query that posts it
(`useTicketPresence`). The query key contains `isReplying`, so starting or
stopping a reply reports at once instead of at the next tick, and
`placeholderData: keepPreviousData` keeps the last answer on screen meanwhile.

- **Replying.** The composer reports through `useReportReplying()`: true only for
  a reply (not a private note) with text that is not just whitespace, false again
  after it is sent. A refused send keeps the text, so it keeps reporting true.
- **Visible tabs only.** TanStack Query does not run `refetchInterval` ticks
  while the tab is hidden, so a forgotten background tab makes no calls. The
  query has `staleTime: 0` because the app's default of a minute would make the
  refetch on focus a no-op.
- **The notice.** A colleague who is replying gets an amber box that says so in
  words and suggests checking with them first; colleagues who are only reading
  get a quiet line. The region is always in the page (`role="status"`, hidden
  while empty) so that a screen reader announces a change rather than an
  insertion. Colour is never the only signal.
- **A failed poll.** The page says it cannot check who else is here, and shows no
  colleagues, instead of leaving an empty region that reads as "nobody".
- **Advice only.** Nothing disables the composer or the send button.

## Keeping the conversation current

The same poll answers when the ticket last changed, so the page needs no second
request to know it is out of date. `TicketPresence` is given the ticket's
`updated_at` as of the render that produced the page. When a poll reports a
**later** time, someone else added a message or changed the ticket and the page
calls `router.refresh()`, which re-renders the Server Components with fresh data
and keeps client state, so a half-written reply stays in the composer.

The comparison is "later than", not "different from". After this member's own
action the page is already ahead of the last poll, and an equality check would
refresh for nothing. Private notes and replies both move `tickets.updated_at` (a
trigger on `messages`), so a colleague's note refreshes the thread too.

The ticket list is a Server Component, so it refreshes the same way: a small
client component (`TicketListRefresh`) calls `router.refresh()` every 30 seconds
while the tab is visible. The filters and the page number are in the URL, so
they survive it. This costs page requests, which the proxy counts against the
page limit ([Rate limiting](rate-limiting.md)), and no Redis commands beyond
that.

## Why polling, and why a route

The browser never talks to Supabase (see [Overview](overview.md)), so Realtime is
out, and a socket server would be a second thing to host. Polling a route keeps
the browser on the one server it already uses and costs nothing to run beyond the
calls. It is a route and not a Server Action because Server Actions from one page
run one after another and would queue behind a reply being sent.

## Protection

Checked in this order, before the database is touched:

1. `Origin` must equal the origin of `NEXT_PUBLIC_APP_URL`. The call writes and
   carries the session cookie, and a browser always sends `Origin` on a `POST`,
   so a call without one, or from another site, gets 403.
2. A valid session (401 otherwise), then one rate-limit check keyed by the member:
   60 calls per 60 seconds, which leaves room for several tabs
   ([Rate limiting](rate-limiting.md)).
3. A company: membership is read under RLS, and a user without one gets 403.

## What it costs on the free Redis

Every call is one rate-limit check, which is the only Redis work the route does.
That is one request to Upstash, billed as 4 commands: the `EVAL` and the `GET`,
`GET` and `INCR` inside the sliding-window script, plus one more `PEXPIRE` when
the first call of a window arrives. The limiter has analytics off, which would add
one more. The figures are from the script in `@upstash/ratelimit` 2.2.4 and
Upstash's published costs for the sliding window
([ratelimit costs](https://upstash.com/docs/redis/sdks/ratelimit-ts/costs),
[billing](https://upstash.com/docs/redis/overall/billing)).

| Per visible tab           | Calls  | Commands      |
| ------------------------- | ------ | ------------- |
| a minute                  | 6      | about 25      |
| an hour                   | 360    | about 1,500   |
| 8 hours a day for 22 days | 63,360 | about 270,000 |

The free plan allows 500,000 commands a month for everything that uses Redis,
including the page limits in the proxy. **One agent keeping one ticket tab visible
for a working month would use over half of it, and two would use all of it.**
These numbers are calculated, not measured on a live database. To measure: open
one ticket tab on the hosted app, leave it visible for 10 minutes and read the
command count in the Upstash console before and after; the calculation expects
about 250 for those ten minutes. If the monthly figure is too high for the number
of agents, lengthen `PRESENCE_POLL_MS` in `src/features/presence/types.ts` (twenty
seconds halves it; the 30-second window in the same file then has to grow with
it, to at least three polls).
