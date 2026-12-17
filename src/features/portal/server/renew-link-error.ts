import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

/**
 * A link that works or that nobody made is refused with P0002. The page
 * answers it like a success, so that asking cannot tell which of the two a
 * link is.
 */
export const isNoSuchLink = (error: unknown) =>
  findPgError(error)?.code === "P0002";

/**
 * The failures of `private.renew_ticket_link` a person can act on, as messages
 * safe to show. Anything else is a bug and returns null.
 */
export function toRenewLinkError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (pg?.code === "54000" && pg.constraint === "ticket_link_renewal_limit") {
    return new ActionError(
      "We have sent several new links already. Check your inbox, or try again in an hour."
    );
  }
  return null;
}
