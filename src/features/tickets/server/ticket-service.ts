import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";

import { listMessageAttachments } from "~/features/attachments/server/repository";
import { ActionError } from "~/server/actions/action-error";
import { withRls } from "~/server/db/client";

import type {
  PostMessageInput,
  RevokeTicketLinksInput,
  UpdateTicketInput,
} from "../schemas";
import { firstReplyState, resolutionState } from "../target-state";
import type { TicketFilters } from "../ticket-filters";
import { TICKETS_PAGE_SIZE } from "../types";
import {
  countQueue,
  findTicket,
  listAssignees,
  listMessages,
  listTickets,
  updateTicket as saveTicket,
} from "./repository";
import { toTicketError } from "./ticket-error";

/** Where both targets of a ticket stand at this moment. */
function targetStates(
  clocks: Parameters<typeof firstReplyState>[0],
  now: Date
) {
  return {
    firstReply: firstReplyState(clocks, now),
    resolution: resolutionState(clocks, now),
  };
}

/**
 * One page of the company's tickets, narrowed by the filters; "mine" is the
 * signed-in user's. It reads one row more than it shows: that
 * row only says there is an older page, so no count of the whole table is needed.
 */
export async function getTicketPage(
  claims: JwtPayload,
  organizationId: string,
  page: number,
  filters: TicketFilters
) {
  const rows = await withRls(claims, (tx) =>
    listTickets(tx, organizationId, {
      limit: TICKETS_PAGE_SIZE + 1,
      offset: (page - 1) * TICKETS_PAGE_SIZE,
      filters,
      userId: claims.sub,
    })
  );
  const now = new Date();
  return {
    tickets: rows.slice(0, TICKETS_PAGE_SIZE).map((row) => ({
      id: row.id,
      number: row.number,
      subject: row.subject,
      requesterName: row.requesterName,
      requesterEmail: row.requesterEmail,
      status: row.status,
      priority: row.priority,
      assigneeName: row.assigneeName,
      updatedAt: row.updatedAt,
      ...targetStates(row, now),
    })),
    hasOlder: rows.length > TICKETS_PAGE_SIZE,
  };
}

/** The numbers on the dashboard: each is also what its filtered list shows. */
export function getQueueCounts(claims: JwtPayload, organizationId: string) {
  return withRls(claims, (tx) => countQueue(tx, organizationId));
}

/**
 * A ticket with its whole conversation, private notes included, and the people
 * it can be given to; or null when it does not exist in the caller's company.
 * Another company's ticket looks exactly like a missing one.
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
    const [messages, assignees] = await Promise.all([
      listMessages(tx, organizationId, ticketId),
      listAssignees(tx, organizationId),
    ]);
    const files = await listMessageAttachments(
      tx,
      organizationId,
      messages.map((message) => message.id)
    );
    return {
      ticket: {
        id: ticket.id,
        number: ticket.number,
        subject: ticket.subject,
        requesterName: ticket.requesterName,
        requesterEmail: ticket.requesterEmail,
        status: ticket.status,
        priority: ticket.priority,
        assigneeId: ticket.assigneeId,
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
        ...targetStates(ticket, new Date()),
      },
      messages: messages.map((message) => ({
        ...message,
        attachments: files
          .filter((file) => file.messageId === message.id)
          .map(({ id, fileName, mimeType, sizeBytes }) => ({
            id,
            fileName,
            mimeType,
            sizeBytes,
          })),
      })),
      assignees,
    };
  });
}

/**
 * Adds a reply or a private note as the signed-in agent. The database decides
 * the author and the company; a reply without a status leaves the ticket
 * waiting for the customer.
 */
export async function postMessage(
  claims: JwtPayload,
  { ticketId, body, isInternal, status, attachmentIds }: PostMessageInput
) {
  // One parameter in Postgres' array syntax; every id is a checked uuid.
  const files = `{${attachmentIds.join(",")}}`;
  try {
    await withRls(claims, (tx) =>
      tx.execute(
        sql`select private.post_message(${ticketId}::uuid, ${body}, ${isInternal}::boolean, ${status ?? null}::text, ${files}::uuid[])`
      )
    );
  } catch (error) {
    throw toTicketError(error) ?? error;
  }
}

/**
 * Changes the status, priority or assignee of a ticket of the caller's company.
 * The database refuses an assignee from another company.
 */
export async function updateTicket(
  claims: JwtPayload,
  organizationId: string,
  { ticketId, ...changes }: UpdateTicketInput
) {
  let found: boolean;
  try {
    found = await withRls(claims, (tx) =>
      saveTicket(tx, organizationId, ticketId, changes)
    );
  } catch (error) {
    throw toTicketError(error) ?? error;
  }
  if (!found) {
    throw new ActionError("That ticket no longer exists.");
  }
}

/**
 * Closes every link the customer has to the ticket, whoever holds it. The
 * database checks that the ticket is the caller's company's; the customer can
 * ask for a new link by mail.
 */
export async function revokeTicketLinks(
  claims: JwtPayload,
  { ticketId }: RevokeTicketLinksInput
) {
  try {
    await withRls(claims, (tx) =>
      tx.execute(sql`select private.revoke_ticket_links(${ticketId}::uuid)`)
    );
  } catch (error) {
    throw toTicketError(error) ?? error;
  }
}
