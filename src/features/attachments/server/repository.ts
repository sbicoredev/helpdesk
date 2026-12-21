import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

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

/** The files of these messages, oldest first, for the conversation to list. */
export function listMessageAttachments(
  tx: Tx,
  organizationId: string,
  messageIds: string[]
) {
  if (messageIds.length === 0) {
    return Promise.resolve([]);
  }
  return tx
    .select({
      id: attachments.id,
      messageId: attachments.messageId,
      fileName: attachments.fileName,
      mimeType: attachments.mimeType,
      sizeBytes: attachments.sizeBytes,
    })
    .from(attachments)
    .where(
      and(
        eq(attachments.organizationId, organizationId),
        inArray(attachments.messageId, messageIds)
      )
    )
    .orderBy(attachments.createdAt, attachments.id);
}

const reservedRow = z.object({ id: z.uuid(), object_path: z.string() });

/**
 * Makes a pending row for a file the caller is about to store, and says where
 * to store it. The database checks the ticket is the caller's company's and
 * discards the caller's oldest pending upload if three already wait.
 */
export async function reserveAttachment(
  tx: Tx,
  ticketId: string,
  file: { fileName: string; mimeType: string; sizeBytes: number }
) {
  const { rows } = await tx.execute(
    sql`select * from private.reserve_attachment(${ticketId}::uuid, ${file.fileName}, ${file.mimeType}, ${file.sizeBytes}::integer)`
  );
  const row = reservedRow.parse(rows[0]);
  return { id: row.id, objectPath: row.object_path };
}

/** Marks a pending upload of the caller's as unwanted; the job removes it. */
export function discardAttachment(tx: Tx, attachmentId: string) {
  return tx.execute(
    sql`select private.discard_attachment(${attachmentId}::uuid)`
  );
}
