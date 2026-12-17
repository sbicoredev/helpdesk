import { sql } from "drizzle-orm";
import { check, integer, primaryKey, text, uuid } from "drizzle-orm/pg-core";

import { app } from "~/features/auth/server/db-schema";
import { TICKET_PRIORITIES } from "~/features/tickets/types";
import { organizations } from "~/features/workspaces/server/db-schema";

/**
 * How quickly a company promises to answer and to resolve a ticket of each
 * priority, in minutes counted round the clock, from one minute to 30 days. Every company has one row for
 * each priority from the moment it exists (a trigger adds them) and nobody
 * adds or removes rows. Owners and admins change the two minute columns.
 */
export const responseTargets = app.table(
  "response_targets",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    priority: text("priority", { enum: TICKET_PRIORITIES }).notNull(),
    firstResponseMinutes: integer("first_response_minutes").notNull(),
    resolutionMinutes: integer("resolution_minutes").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.priority] }),
    check(
      "response_targets_priority_check",
      sql`${table.priority} in ('low', 'normal', 'high', 'urgent')`
    ),
    check(
      "response_targets_first_response_range",
      sql`${table.firstResponseMinutes} between 1 and 43200`
    ),
    check(
      "response_targets_resolution_range",
      sql`${table.resolutionMinutes} between 1 and 43200`
    ),
    // A first reply cannot be due after the ticket should already be resolved.
    check(
      "response_targets_first_before_resolution",
      sql`${table.firstResponseMinutes} <= ${table.resolutionMinutes}`
    ),
  ]
);
