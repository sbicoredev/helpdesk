import "server-only";

import { reportError } from "~/lib/error-reporter";
import { ActionError } from "~/server/actions/action-error";
import { putTicketFile } from "~/server/storage/ticket-files";

import type { AttachmentSummary } from "../types";
import { readAttachment } from "./read-attachment";

/**
 * How one kind of caller reserves and gives up a pending file. Everything
 * between the two is the same for a staff member and a customer.
 */
type PendingFileStore = {
  reserve: (file: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }) => Promise<{ id: string; objectPath: string }>;
  discard: (id: string) => Promise<void>;
};

/**
 * Stores a file that is waiting for the message it will be sent with, and
 * returns what to attach it by. The row is reserved before the object is
 * stored, so an object always has a row the cleanup can find; if Storage fails
 * the row is given up at once. The type and size are read from the bytes.
 */
export async function storePendingFile(
  file: File,
  { reserve, discard }: PendingFileStore
): Promise<AttachmentSummary> {
  const { data, mimeType, fileName } = await readAttachment(file);
  const sizeBytes = data.byteLength;
  const reserved = await reserve({ fileName, mimeType, sizeBytes });
  try {
    await putTicketFile(reserved.objectPath, data, mimeType);
  } catch (error) {
    reportError(error, { scope: "attachment-upload" });
    await discard(reserved.id).catch((discardError) =>
      reportError(discardError, { scope: "attachment-discard" })
    );
    throw new ActionError("Upload failed. Please try again.", {
      cause: error,
    });
  }
  return { id: reserved.id, fileName, mimeType, sizeBytes };
}
