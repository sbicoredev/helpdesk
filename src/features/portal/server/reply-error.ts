import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

export const LINK_CLOSED_MESSAGE =
  "This link has expired or was taken back. Reload the page to ask for a new one.";

/**
 * The failures of `private.post_customer_reply` a person can act on, as
 * messages safe to show. Anything else is a bug and returns null.
 */
export function toReplyError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "P0002") {
    return new ActionError(LINK_CLOSED_MESSAGE);
  }
  if (pg.code === "23514" && pg.constraint === "messages_body_length") {
    return new ActionError("Write between 1 and 5000 characters.");
  }
  return null;
}
