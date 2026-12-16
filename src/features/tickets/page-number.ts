// Far beyond what anyone pages to, and small enough that the offset stays an
// ordinary integer however long the address is.
const MAX_PAGE = 10_000;
const PAGE_FORMAT = /^[1-9]\d{0,4}$/u;

/** The page asked for in `?page=`, or the first page for anything that is not one. */
export function parsePageNumber(value: string | string[] | undefined) {
  if (typeof value !== "string" || !PAGE_FORMAT.test(value)) {
    return 1;
  }
  return Math.min(Number(value), MAX_PAGE);
}
