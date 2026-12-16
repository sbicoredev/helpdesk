type PgError = { code: string; constraint?: string };

const MAX_CAUSE_DEPTH = 4;
const PG_CODE_LENGTH = 5;

/**
 * Drizzle wraps the driver error, so the database's own fields sit on `cause`.
 * The functions in schema `private` raise errors with a SQLSTATE and, where it
 * helps, a constraint name, which is what callers tell them apart by.
 */
export function findPgError(error: unknown, depth = 0): PgError | null {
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
