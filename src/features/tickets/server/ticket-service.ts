import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";

import { withRls } from "~/server/db/client";

import type { PostMessageInput } from "../schemas";
import { TICKETS_PAGE_SIZE } from "../types";
import { findTicket, listMessages, listTickets } from "./repository";
import { toTicketError } from "./ticket-error";

/**
 * One page of the company's tickets. It reads one row more than it shows: that
 * row only says there is an older page, so no count of the whole table is needed.
 */
export async function getTicketPage(
  claims: JwtPayload,
  organizationId: string,
  page: number
) {
  const rows = await withRls(claims, (tx) =>
    listTickets(tx, organizationId, {
      limit: TICKETS_PAGE_SIZE + 1,
      offset: (page - 1) * TICKETS_PAGE_SIZE,
    })
  );
  return {
    tickets: rows.slice(0, TICKETS_PAGE_SIZE),
    hasOlder: rows.length > TICKETS_PAGE_SIZE,
  };
}

/**
 * A ticket with its whole conversation, private notes included, or null when
 * it does not exist in the caller's company. Another company's ticket looks
 * exactly like a missing one.
 */
export function getTicketConversation(
  claims: JwtPayload,
  organizationId: string,
  ticketId: string
) {
  return withRls(claims, async (tx) => {
    const ticket = await findTicket(tx, organizationId, ticketId);
    if (!ticket) {
      return null;
    }
    const messages = await listMessages(tx, organizationId, ticketId);
    return { ticket, messages };
  });
}

/**
 * Adds a reply or a private note as the signed-in agent. The database decides
 * the author and the company; a reply without a status leaves the ticket
 * waiting for the customer.
 */
export async function postMessage(
  claims: JwtPayload,
  { ticketId, body, isInternal, status }: PostMessageInput
) {
  try {
    await withRls(claims, (tx) =>
      tx.execute(
        sql`select private.post_message(${ticketId}::uuid, ${body}, ${isInternal}::boolean, ${status ?? null}::text)`
      )
    );
  } catch (error) {
    throw toTicketError(error) ?? error;
  }
}
