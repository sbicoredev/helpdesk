import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { app } from "~/features/auth/server/db-schema";
import { messages, tickets } from "~/features/tickets/server/db-schema";
import {
  invitations,
  organizations,
} from "~/features/workspaces/server/db-schema";

import { EMAIL_KINDS, EMAIL_STATUSES } from "../types";

/**
 * Mail waiting to go out, written in the same transaction as the change that
 * causes it. Nothing reads or writes this table directly: the server claims
 * and settles rows through the `private.claim_due_emails`, `mark_email_sent`
 * and `mark_email_failed` functions (supabase/migrations/*_email_outbox_security.sql).
 */
export const outboundEmails = app.table(
  "outbound_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: EMAIL_KINDS }).notNull(),
    /** What an `invitation` mail is about; the mail is moot once it is closed. */
    invitationId: uuid("invitation_id").references(() => invitations.id, {
      onDelete: "cascade",
    }),
    /** What a ticket mail is about. */
    ticketId: uuid("ticket_id").references(() => tickets.id, {
      onDelete: "cascade",
    }),
    /** The reply a `ticket_reply` mail carries. */
    messageId: uuid("message_id").references(() => messages.id, {
      onDelete: "cascade",
    }),
    recipient: text("recipient").notNull(),
    status: text("status", { enum: EMAIL_STATUSES })
      .default("pending")
      .notNull(),
    attempts: integer("attempts").default(0).notNull(),
    /** Lease and backoff in one: a claimed row is not due again until then. */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("outbound_emails_organization_id_idx").on(table.organizationId),
    index("outbound_emails_invitation_id_idx").on(table.invitationId),
    index("outbound_emails_ticket_id_idx").on(table.ticketId),
    index("outbound_emails_message_id_idx").on(table.messageId),
    index("outbound_emails_recipient_idx").on(table.recipient, table.createdAt),
    index("outbound_emails_due_idx")
      .on(table.nextAttemptAt)
      .where(sql`${table.status} = 'pending'`),
    index("outbound_emails_sent_at_idx")
      .on(table.sentAt)
      .where(sql`${table.status} = 'sent'`),
    check(
      "outbound_emails_kind_check",
      sql`${table.kind} in ('invitation', 'ticket_confirmation', 'ticket_reply', 'link_renewal')`
    ),
    check(
      "outbound_emails_ticket_check",
      sql`${table.kind} = 'invitation' or ${table.ticketId} is not null`
    ),
    check(
      "outbound_emails_message_check",
      sql`${table.kind} <> 'ticket_reply' or ${table.messageId} is not null`
    ),
    check(
      "outbound_emails_status_check",
      sql`${table.status} in ('pending', 'sent', 'failed')`
    ),
    check("outbound_emails_attempts_check", sql`${table.attempts} >= 0`),
    check(
      "outbound_emails_recipient_length",
      sql`char_length(${table.recipient}) between 3 and 254`
    ),
  ]
);

/**
 * What the mail limits still need to know about mail whose row went away with
 * its company, kept for 24 hours. Without it, deleting a company would reset
 * every limit. Written by a trigger, so it has no foreign keys.
 */
export const deletedEmails = app.table(
  "deleted_emails",
  {
    id: uuid("id").primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    kind: text("kind", { enum: EMAIL_KINDS }).notNull(),
    recipient: text("recipient").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    /** Set when the mail had been handed out, so it used up daily quota. */
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("deleted_emails_recipient_idx").on(table.recipient, table.createdAt),
  ]
);
