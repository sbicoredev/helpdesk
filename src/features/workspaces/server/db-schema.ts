import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { app, profiles } from "~/features/auth/server/db-schema";

import { FRAME_ORIGIN_PATTERN, MAX_FRAME_ORIGINS } from "../frame-origin";
import { INVITABLE_ROLES, WORKSPACE_ROLES } from "../types";

/**
 * One company. Rows are created and deleted only by the `private.create_workspace`
 * and `private.delete_workspace` functions (supabase/migrations/*_workspace_security.sql).
 */
export const organizations = app.table(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Appears in email, so it may not carry a link or control characters. */
    name: text("name").notNull(),
    /** Public page address: /support/<slug>. */
    slug: text("slug").notNull().unique(),
    /** The number the next ticket gets. Taken with an update, which locks the row. */
    nextTicketNumber: integer("next_ticket_number").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** Sites that may show the public form in a frame; see ../frame-origin.ts. */
    allowedOrigins: text("allowed_origins").array().default([]).notNull(),
  },
  (table) => [
    check(
      "organizations_name_length",
      sql`char_length(${table.name}) between 2 and 60`
    ),
    check(
      "organizations_name_plain",
      sql`${table.name} = btrim(${table.name}) and ${table.name} !~ '[[:cntrl:]]' and ${table.name} !~* '(://|www[.]|[a-z0-9][.][a-z]{2,})'`
    ),
    // The pattern is matched against the array's text form. Postgres quotes an
    // element that holds a space, comma, brace, quote or backslash, so no such
    // element can get through.
    check(
      "organizations_allowed_origins",
      sql`cardinality(${table.allowedOrigins}) <= ${sql.raw(String(MAX_FRAME_ORIGINS))} and ${table.allowedOrigins}::text ~ ${sql.raw(`'^[{](${FRAME_ORIGIN_PATTERN}(,${FRAME_ORIGIN_PATTERN})*)?[}]$'`)}`
    ),
    check(
      "organizations_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${table.slug}) between 3 and 40`
    ),
  ]
);

/** A staff account belongs to exactly one company, hence one row per user. */
export const memberships = app.table(
  "memberships",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role", { enum: WORKSPACE_ROLES }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("memberships_organization_id_idx").on(table.organizationId),
    uniqueIndex("memberships_one_owner_idx")
      .on(table.organizationId)
      .where(sql`${table.role} = 'owner'`),
    check(
      "memberships_role_check",
      sql`${table.role} in ('owner', 'admin', 'agent')`
    ),
  ]
);

/**
 * An offer to join a company, matched to the invitee's verified email address
 * when they sign up or sign in: no token exists. Rows are written only by the
 * `private.invite_member`, `accept_invitation` and `revoke_invitation`
 * functions (supabase/migrations/*_team_invitations_security.sql).
 */
export const invitations = app.table(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Lower case, so it can be compared with the address of an account. */
    email: text("email").notNull(),
    role: text("role", { enum: INVITABLE_ROLES }).notNull(),
    /**
     * Who sent it, so it can be taken back when they lose the right to invite.
     * No foreign key: deleting that account must not clear this before the
     * membership trigger has read it.
     */
    invitedBy: uuid("invited_by"),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .default(sql`now() + interval '7 days'`)
      .notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("invitations_organization_id_idx").on(table.organizationId),
    uniqueIndex("invitations_open_email_idx")
      .on(table.organizationId, table.email)
      .where(sql`${table.acceptedAt} is null and ${table.revokedAt} is null`),
    index("invitations_email_idx")
      .on(table.email)
      .where(sql`${table.acceptedAt} is null and ${table.revokedAt} is null`),
    check("invitations_role_check", sql`${table.role} in ('admin', 'agent')`),
    check(
      "invitations_email_format",
      sql`${table.email} = lower(btrim(${table.email})) and char_length(${table.email}) between 3 and 254 and ${table.email} ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'`
    ),
    check(
      "invitations_closed_once",
      sql`not (${table.acceptedAt} is not null and ${table.revokedAt} is not null)`
    ),
  ]
);

/**
 * Who created a company in the last 24 hours, for the limit in
 * `private.create_workspace`. No foreign keys: it must outlive the company.
 */
export const workspaceCreations = app.table(
  "workspace_creations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("workspace_creations_user_id_idx").on(table.userId, table.createdAt),
  ]
);
