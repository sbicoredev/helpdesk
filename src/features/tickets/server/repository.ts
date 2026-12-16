import "server-only";

import { desc, eq } from "drizzle-orm";

import type { Tx } from "~/server/db/client";

import { tickets } from "./db-schema";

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
