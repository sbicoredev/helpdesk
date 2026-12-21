import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";

import { withRls } from "~/server/db/client";
import { getTicketFile } from "~/server/storage/ticket-files";

import { findAttachment } from "./repository";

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
