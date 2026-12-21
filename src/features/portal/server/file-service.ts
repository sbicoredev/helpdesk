import "server-only";

import { storePendingFile } from "~/features/attachments/server/store-pending-file";
import { ActionError } from "~/server/actions/action-error";
import { getTicketFile } from "~/server/storage/ticket-files";

import type {
  AttachFirstFilesInput,
  DiscardCustomerAttachmentInput,
} from "../schemas";
import { hashTicketToken, isTicketToken } from "../ticket-token";
import { LINK_CLOSED_MESSAGE, toReplyError } from "./reply-error";
import {
  attachFirstMessageFiles,
  findCustomerAttachment,
  discardCustomerAttachment as markDiscarded,
  reserveCustomerAttachment,
} from "./repository";

/**
 * What a customer does with files through a ticket link. The link decides the
 * ticket; nothing here takes a company, a ticket or a path from the request,
 * and Storage is asked only after the database has answered.
 */

/** Stores a file for a message the customer has not sent yet. */
export async function uploadCustomerAttachment({
  token,
  file,
}: {
  token: string;
  file: File;
}) {
  if (!isTicketToken(token)) {
    throw new ActionError(LINK_CLOSED_MESSAGE);
  }
  const hash = hashTicketToken(token);
  return await storePendingFile(file, {
    reserve: async (details) => {
      try {
        return await reserveCustomerAttachment(hash, details);
      } catch (error) {
        throw toReplyError(error) ?? error;
      }
    },
    discard: (id) => markDiscarded(hash, id),
  });
}

/** Gives up a stored file that will not be sent. Anything else is left alone. */
export async function discardCustomerAttachment({
  token,
  attachmentId,
}: DiscardCustomerAttachmentInput) {
  if (!isTicketToken(token)) {
    return;
  }
  try {
    await markDiscarded(hashTicketToken(token), attachmentId);
  } catch (error) {
    throw toReplyError(error) ?? error;
  }
}

/** Puts the stored files on the first message of the ticket just filed. */
export async function attachFirstFiles({
  token,
  attachmentIds,
}: AttachFirstFilesInput) {
  if (!isTicketToken(token)) {
    throw new ActionError(LINK_CLOSED_MESSAGE);
  }
  try {
    await attachFirstMessageFiles(hashTicketToken(token), attachmentIds);
  } catch (error) {
    throw toReplyError(error) ?? error;
  }
}

/**
 * A file on a public message of the link's own ticket, with its bytes, or null.
 * An unknown link, a link that no longer works, a private note's file, another
 * ticket's file and a missing object are not told apart.
 */
export async function openCustomerAttachment(
  token: string,
  attachmentId: string
) {
  if (!isTicketToken(token)) {
    return null;
  }
  const row = await findCustomerAttachment(
    hashTicketToken(token),
    attachmentId
  );
  if (!row) {
    return null;
  }
  const file = await getTicketFile(row.objectPath);
  return file ? { fileName: row.fileName, mimeType: row.mimeType, file } : null;
}
