import {
  boolean,
  foreignKey,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { app, profiles } from "~/features/auth/server/db-schema";
import { tickets } from "~/features/tickets/server/db-schema";

/**
 * Who has a ticket open right now. A signed-in member writes their own row from
 * the presence route about every ten seconds, and the scheduled job deletes
 * rows nobody has refreshed. The row says only that someone looked recently:
 * it is advice for colleagues and gates nothing.
 */
export const ticketViewers = app.table(
  "ticket_viewers",
  {
    ticketId: uuid("ticket_id").notNull(),
    /** Repeated from the ticket so policies can filter without a join. */
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** Whether the member has started writing a reply to the customer. */
    isReplying: boolean("is_replying").default(false).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.userId] }),
    foreignKey({
      name: "ticket_viewers_ticket_id_organization_id_fk",
      columns: [table.ticketId, table.organizationId],
      foreignColumns: [tickets.id, tickets.organizationId],
    }).onDelete("cascade"),
  ]
);
