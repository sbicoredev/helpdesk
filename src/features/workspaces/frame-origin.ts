/**
 * The sites a company may let show its form in a frame. They are written into a
 * Content-Security-Policy header, so only a bare origin is accepted: no
 * wildcard, path, space or semicolon.
 *
 * The database check is built from the same pattern (server/db-schema.ts), which
 * is why it is written without backslashes: a drizzle `sql` template drops them.
 */
const LABEL = "[a-z0-9]([a-z0-9-]*[a-z0-9])?";
export const FRAME_ORIGIN_PATTERN = `(https://${LABEL}([.]${LABEL})*|http://localhost)(:[0-9]{1,5})?`;

export const MAX_FRAME_ORIGINS = 5;
/** `https://`, the longest host name there is, and a port. */
export const FRAME_ORIGIN_MAX_LENGTH = 267;

const ORIGIN = new RegExp(`^${FRAME_ORIGIN_PATTERN}$`, "u");

/**
 * Plain http is for a site on the developer's own machine. The database cannot
 * tell where it runs and accepts it, so the caller decides.
 */
export function isFrameOrigin(value: string, allowLocalhost: boolean) {
  return (
    value.length <= FRAME_ORIGIN_MAX_LENGTH &&
    ORIGIN.test(value) &&
    // Refuses what only the parser knows, such as port 99999.
    URL.canParse(value) &&
    (allowLocalhost || value.startsWith("https://"))
  );
}
