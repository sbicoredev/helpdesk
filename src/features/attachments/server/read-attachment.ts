import { ActionError } from "~/server/actions/action-error";

import { cleanFileName } from "../file-name";
import { ATTACHMENT_MAX_BYTES } from "../types";
import { detectAttachmentType } from "./attachment-type";

export const ATTACHMENT_TYPE_MESSAGE = "Attach a PNG, JPEG, WebP or PDF file.";
export const ATTACHMENT_SIZE_MESSAGE = "Attach a file of 4 MB or less.";

/**
 * What an upload really is: the bytes, the type they prove and a name that is
 * safe to keep. The client's Content-Type and extension are ignored. Refuses an
 * empty file, one that is too large and one of any other type.
 */
export async function readAttachment(file: File) {
  if (file.size === 0) {
    throw new ActionError("That file is empty.");
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    throw new ActionError(ATTACHMENT_SIZE_MESSAGE);
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const type = detectAttachmentType(data);
  if (!type) {
    throw new ActionError(ATTACHMENT_TYPE_MESSAGE);
  }
  return {
    data,
    mimeType: type.mime,
    fileName: cleanFileName(file.name, type.extension),
  };
}
