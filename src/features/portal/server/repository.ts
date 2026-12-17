import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import {
  MESSAGE_AUTHOR_TYPES,
  TICKET_STATUSES,
} from "~/features/tickets/types";
import { asServer } from "~/server/db/client";

import type { SubmitTicketInput } from "../schemas";

/**
 * Anonymous visitors have no session and no table access. Everything they may
 * do is one of the `private` functions that `app_server` is allowed to run
 * (supabase/migrations/*_ticket_intake.sql).
 */

const workspaceRow = z.object({ name: z.string() });

const threadSchema = z.object({
  company: z.string(),
  number: z.number().int(),
  subject: z.string(),
  status: z.enum(TICKET_STATUSES),
  createdAt: z.coerce.date(),
  messages: z.array(
    z.object({
      authorType: z.enum(MESSAGE_AUTHOR_TYPES),
      authorName: z.string(),
      body: z.string(),
      createdAt: z.coerce.date(),
    })
  ),
});

export type TicketThread = z.infer<typeof threadSchema>;

/** The company behind a public page, or null for an address nobody has. */
export async function findPublicWorkspace(slug: string) {
  const { rows } = await asServer((db) =>
    db.execute(sql`select * from private.get_public_workspace(${slug})`)
  );
  const [row] = rows;
  return row ? workspaceRow.parse(row) : null;
}

export async function insertTicket({
  slug,
  name,
  email,
  subject,
  message,
}: SubmitTicketInput) {
  await asServer((db) =>
    db.execute(
      sql`select private.submit_ticket(${slug}, ${name}, ${email}, ${subject}, ${message})`
    )
  );
}

/**
 * The conversation behind a ticket link, without the notes that are for the
 * company only, or null for a link that is unknown, expired or revoked.
 */
export async function findTicketThread(tokenHash: string) {
  const { rows } = await asServer((db) =>
    db.execute(
      sql`select private.get_ticket_thread(decode(${tokenHash}, 'hex')) as thread`
    )
  );
  const thread = rows[0]?.thread;
  return thread ? threadSchema.parse(thread) : null;
}

/**
 * Adds the customer's message to the ticket behind the link. The ticket, the
 * company and the author are the link's; the database refuses a link that is
 * unknown, expired or revoked.
 */
export async function insertCustomerReply(tokenHash: string, body: string) {
  await asServer((db) =>
    db.execute(
      sql`select private.post_customer_reply(decode(${tokenHash}, 'hex'), ${body})`
    )
  );
}

/**
 * The company behind a link that did exist but has expired or was revoked, or
 * null for a link that works or that nobody made. It reveals the company name
 * and nothing else about the ticket.
 */
export async function findUnusableLinkCompany(tokenHash: string) {
  const { rows } = await asServer((db) =>
    db.execute(
      sql`select private.get_unusable_link(decode(${tokenHash}, 'hex')) as company`
    )
  );
  const company = rows[0]?.company;
  return typeof company === "string" ? company : null;
}

/**
 * Queues a mail with a new link to the address the ticket already has. The
 * database refuses a link that still works or is unknown, and a fourth request
 * in an hour.
 */
export async function insertLinkRenewal(tokenHash: string) {
  await asServer((db) =>
    db.execute(
      sql`select private.renew_ticket_link(decode(${tokenHash}, 'hex'))`
    )
  );
}
