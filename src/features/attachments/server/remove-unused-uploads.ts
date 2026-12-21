import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { asServer } from "~/server/db/client";
import { removeTicketFiles } from "~/server/storage/ticket-files";

/** Small enough for one Storage request; what is left waits a minute. */
const BATCH_SIZE = 100;

const claimedSchema = z.array(
  z.object({ id: z.uuid(), object_path: z.string() })
);
const resultSchema = z.object({ removed: z.number().int().nonnegative() });

/**
 * Removes uploads that will never be on a message. The database decides which
 * (see private.claim_unused_attachments) and marks them so nothing can attach
 * them any more. The objects go first and the rows second: if Storage fails,
 * the rows stay and are claimed again on the next run.
 */
export async function removeUnusedUploads() {
  const { rows } = await asServer((db) =>
    db.execute(
      sql`select * from private.claim_unused_attachments(${BATCH_SIZE})`
    )
  );
  const claimed = claimedSchema.parse(rows);
  if (claimed.length === 0) {
    return { removed: 0 };
  }
  await removeTicketFiles(claimed.map((file) => file.object_path));
  const ids = `{${claimed.map((file) => file.id).join(",")}}`;
  const deleted = await asServer((db) =>
    db.execute(
      sql`select private.delete_attachments(${ids}::uuid[]) as removed`
    )
  );
  return resultSchema.parse(deleted.rows[0]);
}
