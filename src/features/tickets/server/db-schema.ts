import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { app, profiles } from "~/features/auth/server/db-schema";
import { organizations } from "~/features/workspaces/server/db-schema";

import {
  MESSAGE_AUTHOR_TYPES,
  TICKET_LINK_PURPOSES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "../types";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

/**
 * One customer request. Customers have no account, so signed-in users never
 * create or delete one; staff of the same company can read it and change its
 * status, priority and assignee.
 */
export const tickets = app.table(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Per company, from 1, with no gaps: what people say out loud. */
    number: integer("number").notNull(),
    subject: text("subject").notNull(),
    requesterName: text("requester_name").notNull(),
    /** Lower case. Not verified: the company is told so. */
    requesterEmail: text("requester_email").notNull(),
    status: text("status", { enum: TICKET_STATUSES }).default("open").notNull(),
    priority: text("priority", { enum: TICKET_PRIORITIES })
      .default("normal")
      .notNull(),
    /**
     * The agent working on it. Always a member of the same company: a trigger
     * checks it, and removing a member (or deleting their account) clears it.
     */
    assigneeId: uuid("assignee_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** Latest activity, which the agent list sorts by. */
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /**
     * What the company promised for this ticket's priority, copied when the
     * ticket is filed and again when its priority changes. Editing the
     * company's targets later does not rewrite tickets that already exist.
     */
    firstResponseTargetSeconds: integer(
      "first_response_target_seconds"
    ).notNull(),
    resolutionTargetSeconds: integer("resolution_target_seconds").notNull(),
    /** `created_at` plus the first-reply target. The clock never pauses. */
    firstResponseDueAt: timestamp("first_response_due_at", {
      withTimezone: true,
    }).notNull(),
    /** The first public reply by staff. Null until there is one. */
    firstRespondedAt: timestamp("first_responded_at", { withTimezone: true }),
    /**
     * `created_at` plus the resolution target plus `paused_seconds`. While
     * the ticket is paused it is the due time as of `paused_since`: the
     * pause is added when the ticket opens again.
     */
    resolutionDueAt: timestamp("resolution_due_at", {
      withTimezone: true,
    }).notNull(),
    /** Set while the ticket is resolved, cleared when it is reopened. */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    /**
     * When the ticket last left `open` (waiting for the customer, or
     * resolved); null while it is open. The resolution clock only runs
     * while the ticket is open.
     */
    pausedSince: timestamp("paused_since", { withTimezone: true }),
    /** Time already spent waiting on the customer in earlier pauses. */
    pausedSeconds: integer("paused_seconds").default(0).notNull(),
    /** Set once when the scheduled job tells staff the target ran out. */
    firstResponseBreachNotifiedAt: timestamp(
      "first_response_breach_notified_at",
      { withTimezone: true }
    ),
    resolutionBreachNotifiedAt: timestamp("resolution_breach_notified_at", {
      withTimezone: true,
    }),
    /**
     * What search matches the subject and the requester's name against. The
     * `simple` configuration does no stemming and drops no stop words, so it
     * treats every language alike and "Re" or "the" can be searched for.
     */
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('simple', "subject" || ' ' || "requester_name")`
    ),
  },
  (table) => [
    unique("tickets_organization_id_number_unique").on(
      table.organizationId,
      table.number
    ),
    // Lets messages point at a ticket and its company together, so a message
    // can never belong to one company and a ticket of another.
    unique("tickets_id_organization_id_unique").on(
      table.id,
      table.organizationId
    ),
    // Read backwards for "newest activity first".
    index("tickets_organization_id_updated_at_idx").on(
      table.organizationId,
      table.updatedAt,
      table.id
    ),
    index("tickets_search_vector_idx").using("gin", table.searchVector),
    // For clearing the assignee when an account is deleted.
    index("tickets_assignee_id_idx").on(table.assigneeId),
    // Serves "requester email starts with ..." in search.
    index("tickets_organization_id_requester_email_idx").on(
      table.organizationId,
      table.requesterEmail.op("text_pattern_ops")
    ),
    // The scheduled job looks for clocks that are still running past their due
    // time; a ticket leaves each index when it is answered, paused or announced.
    index("tickets_first_response_due_idx")
      .on(table.firstResponseDueAt)
      .where(
        sql`${table.firstResponseBreachNotifiedAt} is null and ${table.firstRespondedAt} is null and ${table.resolvedAt} is null`
      ),
    index("tickets_resolution_due_idx")
      .on(table.resolutionDueAt)
      .where(
        sql`${table.resolutionBreachNotifiedAt} is null and ${table.status} = 'open'`
      ),
    check("tickets_number_check", sql`${table.number} > 0`),
    check(
      "tickets_targets_positive",
      sql`${table.firstResponseTargetSeconds} > 0 and ${table.resolutionTargetSeconds} > 0`
    ),
    check("tickets_paused_seconds_check", sql`${table.pausedSeconds} >= 0`),
    check(
      "tickets_pause_matches_status",
      sql`(${table.status} = 'open') = (${table.pausedSince} is null)`
    ),
    check(
      "tickets_subject_plain",
      sql`char_length(${table.subject}) between 1 and 150 and ${table.subject} = btrim(${table.subject}) and ${table.subject} !~ '[[:cntrl:]]'`
    ),
    check(
      "tickets_requester_name_plain",
      sql`char_length(${table.requesterName}) between 1 and 100 and ${table.requesterName} = btrim(${table.requesterName}) and ${table.requesterName} !~ '[[:cntrl:]]'`
    ),
    check(
      "tickets_requester_email_format",
      sql`${table.requesterEmail} = lower(btrim(${table.requesterEmail})) and char_length(${table.requesterEmail}) between 3 and 254 and ${table.requesterEmail} ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'`
    ),
    check(
      "tickets_status_check",
      sql`${table.status} in ('open', 'pending', 'resolved')`
    ),
    check(
      "tickets_priority_check",
      sql`${table.priority} in ('low', 'normal', 'high', 'urgent')`
    ),
  ]
);

/**
 * A line in a ticket's conversation: the customer's, or an agent's reply or
 * private note. Notes (`is_internal`) never leave the company.
 */
export const messages = app.table(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull(),
    /** Repeated from the ticket so policies can filter without a join. */
    organizationId: uuid("organization_id").notNull(),
    authorType: text("author_type", { enum: MESSAGE_AUTHOR_TYPES }).notNull(),
    /** Null for customers, and for an agent whose account is gone. */
    authorId: uuid("author_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /** Kept when the author leaves, so the conversation still reads. */
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    isInternal: boolean("is_internal").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** Search matches the body, private notes included: only staff search. */
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('simple', "body")`
    ),
  },
  (table) => [
    index("messages_search_vector_idx").using("gin", table.searchVector),
    // For clearing the author when an account is deleted.
    index("messages_author_id_idx").on(table.authorId),
    // Lets an attachment point at a message and its ticket together.
    unique("messages_id_ticket_id_unique").on(table.id, table.ticketId),
    foreignKey({
      name: "messages_ticket_id_organization_id_fk",
      columns: [table.ticketId, table.organizationId],
      foreignColumns: [tickets.id, tickets.organizationId],
    }).onDelete("cascade"),
    index("messages_ticket_id_created_at_idx").on(
      table.ticketId,
      table.createdAt,
      table.id
    ),
    check(
      "messages_author_type_check",
      sql`${table.authorType} in ('customer', 'agent')`
    ),
    check(
      "messages_author_name_length",
      sql`char_length(${table.authorName}) between 1 and 100`
    ),
    check(
      "messages_body_length",
      sql`char_length(${table.body}) between 1 and 5000 and ${table.body} !~ '^[[:space:]]*$'`
    ),
    check(
      "messages_customer_is_public",
      sql`${table.authorType} <> 'customer' or (${table.authorId} is null and not ${table.isInternal})`
    ),
  ]
);

const bytea = customType<{ data: Buffer }>({
  dataType: () => "bytea",
});

/**
 * The private link in a ticket mail. Only the SHA-256 of the token is stored,
 * so a copy of the database cannot be used to open anyone's ticket. Nothing
 * reads or writes this table directly: `private.issue_ticket_link` creates a
 * link and `private.get_ticket_thread` looks one up.
 */
export const ticketLinks = app.table(
  "ticket_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    tokenHash: bytea("token_hash").notNull(),
    /**
     * `view` is the link in a mail: it reads the thread and replies. `upload`
     * is handed to the form that has just filed a ticket, for a few minutes,
     * and can only put files on that ticket's first message.
     */
    purpose: text("purpose", { enum: TICKET_LINK_PURPOSES })
      .default("view")
      .notNull(),
    /** The message an `upload` link attaches to; null for a `view` link. */
    messageId: uuid("message_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .default(sql`now() + interval '30 days'`)
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("ticket_links_token_hash_unique").on(table.tokenHash),
    // With no message the check is skipped, so a view link is allowed; with
    // one, the message must belong to the link's own ticket.
    foreignKey({
      name: "ticket_links_message_id_ticket_id_fk",
      columns: [table.messageId, table.ticketId],
      foreignColumns: [messages.id, messages.ticketId],
    }).onDelete("cascade"),
    index("ticket_links_ticket_id_idx").on(table.ticketId),
    index("ticket_links_message_id_idx")
      .on(table.messageId)
      .where(sql`${table.messageId} is not null`),
    check(
      "ticket_links_purpose_check",
      sql`${table.purpose} in ('view', 'upload')`
    ),
    check(
      "ticket_links_upload_message_check",
      sql`(${table.purpose} = 'upload') = (${table.messageId} is not null)`
    ),
    check(
      "ticket_links_token_hash_length",
      sql`octet_length(${table.tokenHash}) = 32`
    ),
  ]
);
