import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

/**
 * The failures of `private.submit_ticket` a person can act on, as messages safe
 * to show. Anything else is a bug and returns null.
 */
export function toSubmitTicketError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "P0002") {
    return new ActionError("This support page does not exist.");
  }
  if (pg.code === "54000" && pg.constraint === "tickets_recipient_limit") {
    return new ActionError(
      "We have sent several messages to this address already. Please try again in an hour."
    );
  }
  if (
    pg.code === "23514" &&
    (pg.constraint?.startsWith("tickets_") ||
      pg.constraint?.startsWith("messages_"))
  ) {
    return new ActionError("Check what you entered and try again.");
  }
  return null;
}
