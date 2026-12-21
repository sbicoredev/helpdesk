import { ATTACHMENTS_PER_MESSAGE } from "~/features/attachments/types";
import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

export const LINK_CLOSED_MESSAGE =
  "This link has expired or was taken back. Reload the page to ask for a new one.";

/**
 * The failures of the customer functions that take a ticket link
 * (`post_customer_reply` and the ones that handle files) a person can act on, as
 * messages safe to show. Anything else is a bug and returns null.
 */
export function toReplyError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "P0002" && pg.constraint === "attachments_unavailable") {
    return new ActionError(
      "One of the files is no longer available. Remove it and attach it again."
    );
  }
  if (pg.code === "P0002") {
    return new ActionError(LINK_CLOSED_MESSAGE);
  }
  if (pg.code === "54000" && pg.constraint === "messages_attachment_limit") {
    return new ActionError(
      `Attach at most ${ATTACHMENTS_PER_MESSAGE} files to a message.`
    );
  }
  if (pg.code === "23514" && pg.constraint === "messages_body_length") {
    return new ActionError("Write between 1 and 5000 characters.");
  }
  return null;
}
