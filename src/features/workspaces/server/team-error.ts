import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

export type TeamOperation =
  | "invite"
  | "revoke"
  | "accept"
  | "changeRole"
  | "remove";

const NOT_ALLOWED: Record<TeamOperation, string> = {
  invite: "Your role does not allow that.",
  revoke: "Your role does not allow that.",
  accept: "Sign in with a verified email address to join a workspace.",
  changeRole: "Only the owner can change roles.",
  remove: "Your role does not allow removing that member.",
};

/**
 * The failures of the team functions in schema `private` that a person can act
 * on, as messages safe to show. Anything else is a bug and returns null.
 *
 * The limits are worded without saying why: "this address got several
 * invitations lately" would tell one company about another's invitations.
 */
export function toTeamError(
  error: unknown,
  operation: TeamOperation
): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "42501") {
    return new ActionError(NOT_ALLOWED[operation]);
  }
  if (pg.code === "23001") {
    return new ActionError("The owner and you cannot be removed.");
  }
  if (pg.code === "23505" && pg.constraint === "memberships_pkey") {
    return new ActionError(
      operation === "accept"
        ? "You already belong to a workspace."
        : "That person is already in your workspace."
    );
  }
  if (pg.code === "23505" && pg.constraint === "invitations_open_email_idx") {
    return new ActionError("That address has already been invited.");
  }
  if (pg.code === "23514" && pg.constraint === "invitations_email_format") {
    return new ActionError("Enter a valid email address.");
  }
  if (pg.code === "54000" && pg.constraint === "invitations_open_limit") {
    return new ActionError(
      "Too many invitations are waiting. Revoke some, or wait for them to be accepted."
    );
  }
  if (pg.code === "54000" && pg.constraint === "invitations_recipient_limit") {
    return new ActionError(
      "An invitation cannot be sent to that address right now. Try again tomorrow."
    );
  }
  if (pg.code === "P0002") {
    return new ActionError(
      operation === "changeRole" || operation === "remove"
        ? "That member is no longer in your workspace."
        : "That invitation is no longer available."
    );
  }
  return null;
}
