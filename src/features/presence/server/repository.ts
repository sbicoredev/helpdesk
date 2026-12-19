import "server-only";

import { and, asc, eq, gt, ne, sql } from "drizzle-orm";

import { profiles } from "~/features/auth/server/db-schema";
import { tickets } from "~/features/tickets/server/db-schema";
import type { Tx } from "~/server/db/client";

import { PRESENCE_WINDOW_SECONDS } from "../types";
import { ticketViewers } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits the tables to the
 * caller's own company; the `organizationId` filter is a second, independent
 * guard.
 */

/** When the ticket last changed, or null when no ticket of the company has this id. */
export async function findTicketUpdatedAt(
  tx: Tx,
  organizationId: string,
  ticketId: string
) {
  const [row] = await tx
    .select({ updatedAt: tickets.updatedAt })
    .from(tickets)
    .where(
      and(eq(tickets.organizationId, organizationId), eq(tickets.id, ticketId))
    )
    .limit(1);
  return row?.updatedAt ?? null;
}

/**
 * Says the member has the ticket open: adds their row or refreshes it. A
 * trigger stamps `last_seen_at` with the database's clock on every write, so
 * the caller never supplies a time.
 */
export function recordViewer(
  tx: Tx,
  row: { organizationId: string; ticketId: string; userId: string },
  isReplying: boolean
) {
  return tx
    .insert(ticketViewers)
    .values({ ...row, isReplying })
    .onConflictDoUpdate({
      target: [ticketViewers.ticketId, ticketViewers.userId],
      set: { isReplying },
    });
}

/**
 * Colleagues who checked in recently, in a stable order so the list does not
 * shuffle between polls. The join to `profiles` also drops a member who has
 * left the company: their profile is no longer visible to it.
 */
export function listOtherViewers(
  tx: Tx,
  organizationId: string,
  ticketId: string,
  userId: string
) {
  return tx
    .select({
      userId: ticketViewers.userId,
      name: profiles.name,
      isReplying: ticketViewers.isReplying,
    })
    .from(ticketViewers)
    .innerJoin(profiles, eq(profiles.id, ticketViewers.userId))
    .where(
      and(
        eq(ticketViewers.organizationId, organizationId),
        eq(ticketViewers.ticketId, ticketId),
        ne(ticketViewers.userId, userId),
        gt(
          ticketViewers.lastSeenAt,
          sql`now() - make_interval(secs => ${PRESENCE_WINDOW_SECONDS})`
        )
      )
    )
    .orderBy(asc(profiles.name), asc(ticketViewers.userId));
}
