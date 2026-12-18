import "server-only";

import { and, eq, sql } from "drizzle-orm";

import type { Tx } from "~/server/db/client";

import { PRIORITIES_BY_URGENCY } from "../types";
import { responseTargets } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits the table to the
 * caller's own company and lets only its owner and admins change the minutes;
 * the `organizationId` filter is a second, independent guard.
 */

/** Most urgent first, the order the settings show them in. */
export function listTargets(tx: Tx, organizationId: string) {
  return tx
    .select({
      priority: responseTargets.priority,
      firstResponseMinutes: responseTargets.firstResponseMinutes,
      resolutionMinutes: responseTargets.resolutionMinutes,
    })
    .from(responseTargets)
    .where(eq(responseTargets.organizationId, organizationId))
    .orderBy(
      sql`array_position(${sql.raw(
        `array[${PRIORITIES_BY_URGENCY.map((priority) => `'${priority}'`).join(", ")}]`
      )}, ${responseTargets.priority})`
    );
}

/** False when no row changed: the caller may not edit, or the row is not theirs. */
export async function updateTarget(
  tx: Tx,
  organizationId: string,
  target: {
    priority: (typeof responseTargets.$inferSelect)["priority"];
    firstResponseMinutes: number;
    resolutionMinutes: number;
  }
) {
  const rows = await tx
    .update(responseTargets)
    .set({
      firstResponseMinutes: target.firstResponseMinutes,
      resolutionMinutes: target.resolutionMinutes,
    })
    .where(
      and(
        eq(responseTargets.organizationId, organizationId),
        eq(responseTargets.priority, target.priority)
      )
    )
    .returning({ priority: responseTargets.priority });
  return rows.length > 0;
}
