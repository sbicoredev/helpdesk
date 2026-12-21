import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";

import { toTicketError } from "~/features/tickets/server/ticket-error";
import { withRls } from "~/server/db/client";
import { getTicketFile } from "~/server/storage/ticket-files";

import type { AttachmentSummary } from "../types";
import {
  findAttachment,
  discardAttachment as markDiscarded,
  reserveAttachment,
} from "./repository";
import { storePendingFile } from "./store-pending-file";

/**
 * A file the caller's company holds, with its bytes, or null when there is no
 * such file for them. Another company's file, a pending upload and a missing
 * id are not told apart. The database decides first; only then is Storage
 * asked, with the path the row holds.
 */
export async function openAttachment(
  claims: JwtPayload,
  organizationId: string,
  attachmentId: string
) {
  const row = await withRls(claims, (tx) =>
    findAttachment(tx, organizationId, attachmentId)
  );
  if (!row) {
    return null;
  }
  const file = await getTicketFile(row.objectPath);
  return file ? { fileName: row.fileName, mimeType: row.mimeType, file } : null;
}

/**
 * Stores a file an agent is attaching to a reply they have not sent yet, and
 * returns what to name it when the message is sent.
 */
export function uploadAttachment(
  claims: JwtPayload,
  ticketId: string,
  file: File
): Promise<AttachmentSummary> {
  return storePendingFile(file, {
    reserve: async (details) => {
      try {
        return await withRls(claims, (tx) =>
          reserveAttachment(tx, ticketId, details)
        );
      } catch (error) {
        throw toTicketError(error) ?? error;
      }
    },
    discard: (id) => discardAttachment(claims, id),
  });
}

/** Gives up a pending upload of the caller's. Anything else is left alone. */
export async function discardAttachment(
  claims: JwtPayload,
  attachmentId: string
) {
  try {
    await withRls(claims, (tx) => markDiscarded(tx, attachmentId));
  } catch (error) {
    throw toTicketError(error) ?? error;
  }
}
