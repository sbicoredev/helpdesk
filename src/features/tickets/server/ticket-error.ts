import { ATTACHMENTS_PER_MESSAGE } from "~/features/attachments/types";
import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

/**
 * The failures of the ticket functions in schema `private` that a person can
 * act on, as messages safe to show. Anything else is a bug and returns null.
 */
export function toTicketError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "42501") {
    return new ActionError("Your role does not allow that.");
  }
  if (pg.code === "P0002" && pg.constraint === "attachments_unavailable") {
    return new ActionError(
      "One of the files is no longer available. Remove it and attach it again."
    );
  }
  if (pg.code === "P0002") {
    return new ActionError("That ticket no longer exists.");
  }
  if (pg.code === "54000" && pg.constraint === "messages_attachment_limit") {
    return new ActionError(
      `Attach at most ${ATTACHMENTS_PER_MESSAGE} files to a message.`
    );
  }
  if (pg.code === "23514" && pg.constraint === "tickets_assignee_member") {
    return new ActionError("That person is not in your workspace.");
  }
  if (pg.code === "23514" && pg.constraint === "messages_body_length") {
    return new ActionError("Write between 1 and 5000 characters.");
  }
  return null;
}
