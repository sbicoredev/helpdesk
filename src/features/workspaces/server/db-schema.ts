import { sql } from "drizzle-orm";
import {
  check,
  index,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { app, profiles } from "~/features/auth/server/db-schema";

import { WORKSPACE_ROLES } from "../types";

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
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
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
