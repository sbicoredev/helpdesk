import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";

import { toTicketError } from "~/features/tickets/server/ticket-error";
import { reportError } from "~/lib/error-reporter";
import { ActionError } from "~/server/actions/action-error";
import { withRls } from "~/server/db/client";
import { getTicketFile, putTicketFile } from "~/server/storage/ticket-files";

import type { AttachmentSummary } from "../types";
import { readAttachment } from "./read-attachment";
import {
  findAttachment,
  discardAttachment as markDiscarded,
  reserveAttachment,
} from "./repository";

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
 * returns what to name it when the message is sent. The row is reserved before
 * the object is stored, so an object always has a row the cleanup can find; if
 * Storage fails the row is given up at once.
 */
export async function uploadAttachment(
  claims: JwtPayload,
  ticketId: string,
  file: File
): Promise<AttachmentSummary> {
  const { data, mimeType, fileName } = await readAttachment(file);
  let reserved: { id: string; objectPath: string };
  try {
    reserved = await withRls(claims, (tx) =>
      reserveAttachment(tx, ticketId, {
        fileName,
        mimeType,
        sizeBytes: data.byteLength,
      })
    );
  } catch (error) {
    throw toTicketError(error) ?? error;
  }
  try {
    await putTicketFile(reserved.objectPath, data, mimeType);
  } catch (error) {
    reportError(error, { scope: "attachment-upload" });
    await discardAttachment(claims, reserved.id).catch((discardError) =>
      reportError(discardError, { scope: "attachment-discard" })
    );
    throw new ActionError("Upload failed. Please try again.", {
      cause: error,
    });
  }
  return { id: reserved.id, fileName, mimeType, sizeBytes: data.byteLength };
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
