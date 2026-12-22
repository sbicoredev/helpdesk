import "server-only";

import type { SQL } from "drizzle-orm";
import { and, asc, desc, eq, gte, isNull, lte, ne, or, sql } from "drizzle-orm";

import { profiles } from "~/features/auth/server/db-schema";
import { memberships } from "~/features/workspaces/server/db-schema";
import type { Tx } from "~/server/db/client";

import type { TicketFilters } from "../ticket-filters";
import { messages, tickets } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits the tables to the
 * caller's own company; the `organizationId` filter is a second, independent
 * guard.
 */

/**
 * Nobody has it and it is not finished: the tickets that still wait for
 * someone to take them. A resolved ticket without an assignee is done, not
 * waiting. The list filter and the dashboard count both use this, so they
 * always agree.
 */
const unassigned = and(
  isNull(tickets.assigneeId),
  ne(tickets.status, "resolved")
);

/**
 * A clock that is still running past its due time: nobody has answered a ticket
 * whose first reply is due, or an open ticket's resolution is due. A ticket that
 * waits for the customer or is resolved has stopped its resolution clock, and
 * one that was answered or resolved has nothing left to answer, so neither is
 * overdue even if it missed a target earlier. The scheduled job announces
 * exactly these tickets, so the list and the notifications agree.
 */
const overdue = or(
  and(
    isNull(tickets.firstRespondedAt),
    isNull(tickets.resolvedAt),
    lte(tickets.firstResponseDueAt, sql`now()`)
  ),
  and(eq(tickets.status, "open"), lte(tickets.resolutionDueAt, sql`now()`))
);

/**
 * When the next running clock is due: the earlier of the two that still run,
 * and nothing for a ticket with none. Past times sort first, so the most
 * overdue ticket leads.
 */
const nextDueAt = sql`least(
  case when ${tickets.firstRespondedAt} is null and ${tickets.resolvedAt} is null
    then ${tickets.firstResponseDueAt} end,
  case when ${tickets.status} = 'open' then ${tickets.resolutionDueAt} end
)`;

/**
 * Tickets the search function finds in the caller's company: by words in the
 * subject, the requester's name or any message, by number, or by the start of
 * the requester's address. It is a function because a plain query under Row
 * Level Security cannot use the text search indexes; it finds the company
 * itself, so there is no company to pass.
 */
const foundBySearch = (query: string) =>
  sql`${tickets.id} in (select ticket_id from private.search_tickets(${query}))`;

function filterConditions(filters: TicketFilters, userId: string) {
  return [
    filters.query ? foundBySearch(filters.query) : undefined,
    filters.targets === "overdue" ? overdue : undefined,
    filters.status ? eq(tickets.status, filters.status) : undefined,
    filters.assignee === "me" ? eq(tickets.assigneeId, userId) : undefined,
    filters.assignee === "unassigned" ? unassigned : undefined,
  ];
}

/** A ticket as a list shows it, with the clocks its targets are read from. */
const selectTicketRows = (tx: Tx) =>
  tx
    .select({
      id: tickets.id,
      number: tickets.number,
      subject: tickets.subject,
      requesterName: tickets.requesterName,
      requesterEmail: tickets.requesterEmail,
      status: tickets.status,
      priority: tickets.priority,
      assigneeName: profiles.name,
      updatedAt: tickets.updatedAt,
      firstResponseDueAt: tickets.firstResponseDueAt,
      firstRespondedAt: tickets.firstRespondedAt,
      resolutionDueAt: tickets.resolutionDueAt,
      resolvedAt: tickets.resolvedAt,
      pausedSince: tickets.pausedSince,
    })
    .from(tickets)
    .leftJoin(profiles, eq(profiles.id, tickets.assigneeId));

/**
 * Newest activity first, which the `(organization_id, updated_at, id)` index
 * serves read backwards, or, when asked, the ticket due soonest first and the
 * rest by activity. `id` breaks ties so a page boundary never repeats or skips
 * a ticket that shares a timestamp.
 */
export function listTickets(
  tx: Tx,
  organizationId: string,
  {
    limit,
    offset,
    filters,
    userId,
  }: { limit: number; offset: number; filters: TicketFilters; userId: string }
) {
  return selectTicketRows(tx)
    .where(
      and(
        eq(tickets.organizationId, organizationId),
        ...filterConditions(filters, userId)
      )
    )
    .orderBy(
      ...(filters.sort === "due" ? [sql`${nextDueAt} asc nulls last`] : []),
      desc(tickets.updatedAt),
      desc(tickets.id)
    )
    .limit(limit)
    .offset(offset);
}

export async function findTicket(
  tx: Tx,
  organizationId: string,
  ticketId: string
) {
  const [row] = await tx
    .select({
      id: tickets.id,
      number: tickets.number,
      subject: tickets.subject,
      requesterName: tickets.requesterName,
      requesterEmail: tickets.requesterEmail,
      status: tickets.status,
      priority: tickets.priority,
      assigneeId: tickets.assigneeId,
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
      firstResponseDueAt: tickets.firstResponseDueAt,
      firstRespondedAt: tickets.firstRespondedAt,
      resolutionDueAt: tickets.resolutionDueAt,
      resolvedAt: tickets.resolvedAt,
      pausedSince: tickets.pausedSince,
    })
    .from(tickets)
    .where(
      and(eq(tickets.organizationId, organizationId), eq(tickets.id, ticketId))
    )
    .limit(1);
  return row ?? null;
}

/** Oldest first, private notes included: this is what the company sees. */
export function listMessages(tx: Tx, organizationId: string, ticketId: string) {
  return tx
    .select({
      id: messages.id,
      authorType: messages.authorType,
      authorName: messages.authorName,
      body: messages.body,
      isInternal: messages.isInternal,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(
      and(
        eq(messages.organizationId, organizationId),
        eq(messages.ticketId, ticketId)
      )
    )
    .orderBy(asc(messages.createdAt), asc(messages.id));
}

/** Everyone in the company, the owner and admins included: they work tickets too. */
export function listAssignees(tx: Tx, organizationId: string) {
  return tx
    .select({ userId: memberships.userId, name: profiles.name })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.userId))
    .where(eq(memberships.organizationId, organizationId))
    .orderBy(asc(profiles.name), asc(memberships.userId));
}

/**
 * Changes only what is given; an `assigneeId` of null clears it. The database
 * grants these three columns and no others, and rejects an assignee from
 * another company. False when no ticket of the company has this id.
 */
export async function updateTicket(
  tx: Tx,
  organizationId: string,
  ticketId: string,
  changes: Partial<
    Pick<typeof tickets.$inferInsert, "status" | "priority" | "assigneeId">
  >
) {
  const rows = await tx
    .update(tickets)
    .set(changes)
    .where(
      and(eq(tickets.organizationId, organizationId), eq(tickets.id, ticketId))
    )
    .returning({ id: tickets.id });
  return rows.length > 0;
}

/** How many tickets are open, waiting for the customer, and waiting to be taken. */
export async function countQueue(tx: Tx, organizationId: string) {
  const [row] = await tx
    .select({
      open: sql<number>`count(*) filter (where ${tickets.status} = 'open')`.mapWith(
        Number
      ),
      pending:
        sql<number>`count(*) filter (where ${tickets.status} = 'pending')`.mapWith(
          Number
        ),
      unassigned: sql<number>`count(*) filter (where ${unassigned})`.mapWith(
        Number
      ),
    })
    .from(tickets)
    .where(eq(tickets.organizationId, organizationId));
  return row ?? { open: 0, pending: 0, unassigned: 0 };
}

/** Tickets with a clock still running, the most overdue or soonest due first. */
export function listDueTickets(tx: Tx, organizationId: string, limit: number) {
  return selectTicketRows(tx)
    .where(
      and(
        eq(tickets.organizationId, organizationId),
        sql`${nextDueAt} is not null`
      )
    )
    .orderBy(sql`${nextDueAt} asc`, desc(tickets.id))
    .limit(limit);
}

/** The unfinished tickets one member has, newest activity first. */
export function listUnresolvedAssigned(
  tx: Tx,
  organizationId: string,
  userId: string,
  limit: number
) {
  return selectTicketRows(tx)
    .where(
      and(
        eq(tickets.organizationId, organizationId),
        eq(tickets.assigneeId, userId),
        ne(tickets.status, "resolved")
      )
    )
    .orderBy(desc(tickets.updatedAt), desc(tickets.id))
    .limit(limit);
}

/**
 * How the targets of the tickets filed in the last `days` days turned out, by
 * the rules of `target-state.ts`. A target that can still be met is in neither
 * number.
 */
export async function countTargetOutcomes(
  tx: Tx,
  organizationId: string,
  days: number
) {
  const answeredAt = sql`coalesce(${tickets.firstRespondedAt}, ${tickets.resolvedAt})`;
  const count = (condition: SQL) =>
    sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  const [row] = await tx
    .select({
      firstReplyMet: count(sql`${answeredAt} <= ${tickets.firstResponseDueAt}`),
      firstReplyMissed: count(
        sql`coalesce(${answeredAt}, now()) > ${tickets.firstResponseDueAt}`
      ),
      resolutionMet: count(
        sql`${tickets.status} = 'resolved' and ${tickets.pausedSince} <= ${tickets.resolutionDueAt}`
      ),
      resolutionMissed: count(
        sql`coalesce(${tickets.pausedSince}, now()) > ${tickets.resolutionDueAt}`
      ),
    })
    .from(tickets)
    .where(
      and(
        eq(tickets.organizationId, organizationId),
        sql`${tickets.createdAt} > now() - make_interval(days => ${days}::int)`
      )
    );
  return (
    row ?? {
      firstReplyMet: 0,
      firstReplyMissed: 0,
      resolutionMet: 0,
      resolutionMissed: 0,
    }
  );
}

/** Tickets per UTC day of `column` from `since` on. Quiet days have no row. */
function countByDay(
  tx: Tx,
  organizationId: string,
  column: typeof tickets.createdAt | typeof tickets.resolvedAt,
  since: Date
) {
  const day = sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD')`;
  return tx
    .select({ day, count: sql<number>`count(*)`.mapWith(Number) })
    .from(tickets)
    .where(and(eq(tickets.organizationId, organizationId), gte(column, since)))
    .groupBy(sql`1`);
}

export const countFiledByDay = (tx: Tx, organizationId: string, since: Date) =>
  countByDay(tx, organizationId, tickets.createdAt, since);

/** A ticket that was reopened is not counted: it has no resolution any more. */
export const countResolvedByDay = (
  tx: Tx,
  organizationId: string,
  since: Date
) => countByDay(tx, organizationId, tickets.resolvedAt, since);

export function countUnresolvedByPriority(tx: Tx, organizationId: string) {
  return tx
    .select({
      priority: tickets.priority,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(tickets)
    .where(
      and(
        eq(tickets.organizationId, organizationId),
        ne(tickets.status, "resolved")
      )
    )
    .groupBy(tickets.priority);
}

/** A null `assigneeId` is the tickets nobody has. */
export function countUnresolvedByAssignee(tx: Tx, organizationId: string) {
  return tx
    .select({
      assigneeId: tickets.assigneeId,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(tickets)
    .where(
      and(
        eq(tickets.organizationId, organizationId),
        ne(tickets.status, "resolved")
      )
    )
    .groupBy(tickets.assigneeId);
}
