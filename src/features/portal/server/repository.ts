import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { ATTACHMENT_MIME_TYPES } from "~/features/attachments/types";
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
const frameOriginsRow = z.object({ origins: z.array(z.string()).nullable() });
const uploadTokenRow = z.object({ token: z.string().nullable() });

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
      attachments: z.array(
        z.object({
          id: z.uuid(),
          fileName: z.string(),
          mimeType: z.enum(ATTACHMENT_MIME_TYPES),
          sizeBytes: z.number().int(),
        })
      ),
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

/** The sites that may frame a company's form; none for an unknown address. */
export async function findFrameOrigins(slug: string) {
  const { rows } = await asServer((db) =>
    db.execute(sql`select private.get_frame_origins(${slug}) as origins`)
  );
  return frameOriginsRow.parse(rows[0]).origins ?? [];
}

/**
 * Files the ticket and its first message. Returns the token of an upload link
 * for that message when files are to follow, or null. The token exists nowhere
 * else: only its hash is stored.
 */
export async function insertTicket({
  slug,
  name,
  email,
  subject,
  message,
  withFiles,
}: SubmitTicketInput) {
  const { rows } = await asServer((db) =>
    db.execute(
      sql`select private.submit_ticket(${slug}, ${name}, ${email}, ${subject}, ${message}, ${withFiles}::boolean) as token`
    )
  );
  return uploadTokenRow.parse(rows[0]).token;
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
 * Adds the customer's message, with the files they stored for it, to the ticket
 * behind the link. The ticket, the company and the author are the link's; the
 * database refuses a link that is unknown, expired or revoked, and a file that
 * is not this customer's pending upload on this ticket.
 */
export async function insertCustomerReply(
  tokenHash: string,
  body: string,
  attachmentIds: string[]
) {
  await asServer((db) =>
    db.execute(
      sql`select private.post_customer_reply(decode(${tokenHash}, 'hex'), ${body}, ${toUuidArray(attachmentIds)}::uuid[])`
    )
  );
}

// An array parameter in Postgres' own text form; the ids are UUIDs, which the
// schema has already checked, so nothing in it needs quoting.
const toUuidArray = (ids: string[]) => `{${ids.join(",")}}`;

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

const reservedRow = z.object({ id: z.uuid(), object_path: z.string() });
const storedFileRow = z.object({
  object_path: z.string(),
  file_name: z.string(),
  mime_type: z.string(),
});

/**
 * Makes a pending row for a file the customer is about to store and says where
 * to store it. The ticket is the link's; the database discards the oldest
 * pending file when three already wait, and refuses a link that does not work.
 */
export async function reserveCustomerAttachment(
  tokenHash: string,
  file: { fileName: string; mimeType: string; sizeBytes: number }
) {
  const { rows } = await asServer((db) =>
    db.execute(
      sql`select * from private.reserve_customer_attachment(decode(${tokenHash}, 'hex'), ${file.fileName}, ${file.mimeType}, ${file.sizeBytes}::integer)`
    )
  );
  const row = reservedRow.parse(rows[0]);
  return { id: row.id, objectPath: row.object_path };
}

/** Marks a pending file of the link's ticket as unwanted; the job removes it. */
export async function discardCustomerAttachment(
  tokenHash: string,
  attachmentId: string
) {
  await asServer((db) =>
    db.execute(
      sql`select private.discard_customer_attachment(decode(${tokenHash}, 'hex'), ${attachmentId}::uuid)`
    )
  );
}

/**
 * Puts the files on the first message of the ticket an upload link was made
 * for. Only an upload link may; the database refuses any other.
 */
export async function attachFirstMessageFiles(
  tokenHash: string,
  attachmentIds: string[]
) {
  await asServer((db) =>
    db.execute(
      sql`select private.attach_first_message_files(decode(${tokenHash}, 'hex'), ${toUuidArray(attachmentIds)}::uuid[])`
    )
  );
}

/**
 * Where a file on a public message of the link's own ticket is stored, and what
 * to call it; null for anything else, whatever the reason.
 */
export async function findCustomerAttachment(
  tokenHash: string,
  attachmentId: string
) {
  const { rows } = await asServer((db) =>
    db.execute(
      sql`select * from private.get_customer_attachment(decode(${tokenHash}, 'hex'), ${attachmentId}::uuid)`
    )
  );
  const [row] = rows;
  if (!row) {
    return null;
  }
  const file = storedFileRow.parse(row);
  return {
    objectPath: file.object_path,
    fileName: file.file_name,
    mimeType: file.mime_type,
  };
}
