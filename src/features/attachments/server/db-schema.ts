import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { app, profiles } from "~/features/auth/server/db-schema";
import { messages, tickets } from "~/features/tickets/server/db-schema";

import { ATTACHMENT_MAX_BYTES, ATTACHMENT_MIME_TYPES } from "../types";

/**
 * A file on a ticket. The bytes live in the private `ticket-files` bucket; this
 * row says whose they are and where. Nothing writes the table directly:
 * `private` functions reserve a row before the file is stored, and attach it to
 * a message once the author sends that message.
 *
 * A row without a `message_id` is a pending upload. Nobody but its uploader
 * knows its id, no reader can see it, and the scheduled job removes it (and its
 * object) when it is discarded or has waited a day.
 */
export const attachments = app.table(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Repeated from the ticket so policies can filter without a join. */
    organizationId: uuid("organization_id").notNull(),
    ticketId: uuid("ticket_id").notNull(),
    /** Null while the upload waits for the message it belongs to. */
    messageId: uuid("message_id"),
    /** The agent who uploaded it; null for a customer, or once the agent is gone. */
    uploaderId: uuid("uploader_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /**
     * `<company>/<ticket>/<id>.<extension>`, derived from the row itself so the
     * client's file name can never reach the path.
     */
    objectPath: text("object_path")
      .notNull()
      .generatedAlwaysAs(
        sql`"organization_id"::text || '/' || "ticket_id"::text || '/' || "id"::text || case "mime_type" when 'image/png' then '.png' when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' when 'application/pdf' then '.pdf' end`
      ),
    /** What the client called it. Shown and offered as the download name only. */
    fileName: text("file_name").notNull(),
    /** Taken from the file's own bytes by the server, never from the client. */
    mimeType: text("mime_type", { enum: ATTACHMENT_MIME_TYPES }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** Set on a pending upload that is no longer wanted; the job removes it. */
    discardedAt: timestamp("discarded_at", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "attachments_ticket_id_organization_id_fk",
      columns: [table.ticketId, table.organizationId],
      foreignColumns: [tickets.id, tickets.organizationId],
    }).onDelete("cascade"),
    // With no message the check is skipped, so a pending upload is allowed; with
    // one, the message must belong to the same ticket.
    foreignKey({
      name: "attachments_message_id_ticket_id_fk",
      columns: [table.messageId, table.ticketId],
      foreignColumns: [messages.id, messages.ticketId],
    }).onDelete("cascade"),
    index("attachments_ticket_id_idx").on(table.ticketId),
    // The customer's thread looks up the files of each message.
    index("attachments_message_id_idx").on(table.messageId),
    index("attachments_uploader_id_idx").on(table.uploaderId),
    // What the cleanup job scans: only rows nobody attached stay in it.
    index("attachments_unattached_idx")
      .on(table.createdAt)
      .where(sql`${table.messageId} is null`),
    check(
      "attachments_mime_type_check",
      sql`${table.mimeType} in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')`
    ),
    check(
      "attachments_size_bytes_check",
      sql.raw(`"size_bytes" between 1 and ${ATTACHMENT_MAX_BYTES}`)
    ),
    check(
      "attachments_file_name_plain",
      sql`char_length(${table.fileName}) between 1 and 255 and ${table.fileName} = btrim(${table.fileName}) and ${table.fileName} !~ '[[:cntrl:]]'`
    ),
    check(
      "attachments_discarded_unattached",
      sql`${table.discardedAt} is null or ${table.messageId} is null`
    ),
  ]
);
