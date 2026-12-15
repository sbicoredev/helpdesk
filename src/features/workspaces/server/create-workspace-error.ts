import { ActionError } from "~/server/actions/action-error";

type PgError = { code: string; constraint?: string };

const MAX_CAUSE_DEPTH = 4;
const PG_CODE_LENGTH = 5;

/** Drizzle wraps the driver error, so the database's own fields sit on `cause`. */
function findPgError(error: unknown, depth = 0): PgError | null {
  if (typeof error !== "object" || !error || depth >= MAX_CAUSE_DEPTH) {
    return null;
  }
  const { code, constraint, cause } = error as Record<string, unknown>;
  if (typeof code === "string" && code.length === PG_CODE_LENGTH) {
    return {
      code,
      constraint: typeof constraint === "string" ? constraint : undefined,
    };
  }
  return findPgError(cause, depth + 1);
}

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
