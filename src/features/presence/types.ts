/** How often an open ticket tells the server it is still being looked at. */
export const PRESENCE_POLL_MS = 10_000;

/**
 * How recently a colleague must have checked in to count as being on the
 * ticket: three missed polls. The database function that deletes old rows
 * (private.delete_stale_ticket_viewers) keeps them a little longer than this.
 */
export const PRESENCE_WINDOW_SECONDS = 30;

/** A colleague with the same ticket open. */
export type TicketViewer = {
  userId: string;
  name: string;
  isReplying: boolean;
};
