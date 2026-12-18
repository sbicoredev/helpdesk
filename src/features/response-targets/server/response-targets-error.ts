import { ActionError } from "~/server/actions/action-error";
import { findPgError } from "~/server/db/pg-error";

/**
 * The failures of writing response targets that a person can act on, as
 * messages safe to show. Anything else is a bug and returns null.
 */
export function toResponseTargetError(error: unknown): ActionError | null {
  const pg = findPgError(error);
  if (!pg) {
    return null;
  }
  if (pg.code === "42501") {
    return new ActionError("Your role does not allow that.");
  }
  if (pg.code === "23514") {
    if (pg.constraint === "response_targets_first_before_resolution") {
      return new ActionError(
        "A first reply cannot be due after the resolution."
      );
    }
    if (
      pg.constraint === "response_targets_first_response_range" ||
      pg.constraint === "response_targets_resolution_range"
    ) {
      return new ActionError("Use between 1 minute and 30 days.");
    }
  }
  return null;
}
