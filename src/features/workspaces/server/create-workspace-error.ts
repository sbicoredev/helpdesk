import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

/**
 * The failures of `private.create_workspace` a person can act on, as messages
 * safe to show. Anything else is a bug and returns null.
 */
export function toCreateWorkspaceError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "23505" && pg.constraint === "organizations_slug_unique") {
    return new ActionError("That address is already taken. Choose another.");
  }
  if (pg.code === "23505" && pg.constraint === "memberships_pkey") {
    return new ActionError("You already belong to a workspace.");
  }
  if (pg.code === "54000" && pg.constraint === "workspaces_creation_limit") {
    return new ActionError(
      "You have created several workspaces today. Please try again tomorrow."
    );
  }
  if (pg.code === "42501") {
    return new ActionError(
      "Sign in with a verified email address to create a workspace."
    );
  }
  if (pg.code === "23514" && pg.constraint?.startsWith("organizations_")) {
    return new ActionError("Check the company name and address.");
  }
  return null;
}
