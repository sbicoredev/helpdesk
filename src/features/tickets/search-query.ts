/** Long enough for a sentence from a customer, short enough to stay in an address. */
export const SEARCH_MAX_LENGTH = 100;

/**
 * The words in `?q=`, tidied: control characters (a NUL byte makes Postgres
 * reject the whole query) and runs of spaces become one space, and the ends
 * are trimmed. Nothing for a missing, repeated or blank value.
 */
export function parseSearchQuery(value: string | string[] | undefined) {
  if (typeof value !== "string") {
    return;
  }
  const query = value
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, SEARCH_MAX_LENGTH)
    .trim();
  return query || undefined;
}
