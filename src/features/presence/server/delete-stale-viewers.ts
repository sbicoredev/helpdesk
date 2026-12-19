import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { asServer } from "~/server/db/client";

const resultSchema = z.object({ removed: z.number().int().nonnegative() });

/**
 * Forgets who had a ticket open a while ago. The database decides what is
 * stale (see private.delete_stale_ticket_viewers); this only starts it. Safe
 * to run as often as the schedule likes. Returns how many rows it removed.
 */
export async function deleteStaleViewers() {
  const { rows } = await asServer((db) =>
    db.execute(sql`select private.delete_stale_ticket_viewers() as removed`)
  );
  return resultSchema.parse(rows[0]);
}
