import { detectImageType } from "~/server/storage/image-type";

import type { AttachmentMimeType } from "../types";

const PDF_SIGNATURE = "%PDF-";

/**
 * The type according to the file's own bytes, or null for anything a ticket
 * does not take. The name and Content-Type come from the client and prove
 * nothing. A PDF must start with its header: readers tolerate junk before it,
 * but a file that does is not worth the doubt. SVG and HTML are not accepted
 * under any name, since both can carry script.
 */
export function detectAttachmentType(
  data: Uint8Array
): { extension: string; mime: AttachmentMimeType } | null {
  const image = detectImageType(data);
  if (image) {
    return { extension: image.ext, mime: image.mime };
  }
  if (
    String.fromCharCode(...data.slice(0, PDF_SIGNATURE.length)) ===
    PDF_SIGNATURE
  ) {
    return { extension: "pdf", mime: "application/pdf" };
  }
  return null;
}
