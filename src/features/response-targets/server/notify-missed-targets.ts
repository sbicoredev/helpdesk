import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { asServer } from "~/server/db/client";

const resultSchema = z.object({ notified: z.number().int().nonnegative() });

/**
 * Tells staff about tickets whose first reply or resolution has run out. The
 * database decides which tickets and who is told, and marks each so it is
 * announced once (see the missed_target_notices migration); this only starts
 * it. Safe to run as often as the schedule likes. Returns how many
 * notifications it made.
 */
export async function notifyMissedTargets() {
  const { rows } = await asServer((db) =>
    db.execute(sql`select private.notify_missed_targets() as notified`)
  );
  return resultSchema.parse(rows[0]);
}
