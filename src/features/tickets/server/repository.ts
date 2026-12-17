import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";

import type { Tx } from "~/server/db/client";

import { messages, tickets } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits the tables to the
 * caller's own company; the `organizationId` filter is a second, independent
 * guard.
 */

/**
 * Newest activity first, which the `(organization_id, updated_at, id)` index
 * serves read backwards. `id` breaks ties so a page boundary never repeats or
 * skips a ticket that shares a timestamp.
 */
export function listTickets(
  tx: Tx,
  organizationId: string,
  { limit, offset }: { limit: number; offset: number }
) {
  return tx
    .select({
      id: tickets.id,
      number: tickets.number,
      subject: tickets.subject,
      requesterName: tickets.requesterName,
      requesterEmail: tickets.requesterEmail,
      status: tickets.status,
      priority: tickets.priority,
      updatedAt: tickets.updatedAt,
    })
    .from(tickets)
    .where(eq(tickets.organizationId, organizationId))
    .orderBy(desc(tickets.updatedAt), desc(tickets.id))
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
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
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
