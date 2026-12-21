import "server-only";

import { and, eq } from "drizzle-orm";

import type { Tx } from "~/server/db/client";

import { attachments } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits the table to the
 * caller's own company and to files already attached to a message; the
 * `organizationId` filter is a second, independent guard.
 */

/** Where an attached file of the company is stored, and what to call it. */
export async function findAttachment(
  tx: Tx,
  organizationId: string,
  attachmentId: string
) {
  const [row] = await tx
    .select({
      objectPath: attachments.objectPath,
      fileName: attachments.fileName,
      mimeType: attachments.mimeType,
    })
    .from(attachments)
    .where(
      and(
        eq(attachments.organizationId, organizationId),
        eq(attachments.id, attachmentId)
      )
    )
    .limit(1);
  return row ?? null;
}
