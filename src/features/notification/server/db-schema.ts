import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { app, profiles } from "~/features/auth/server/db-schema";

import type { NotificationAction, NotificationStatus } from "../types";

export const notification = app.table(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    status: text("status")
      .$type<NotificationStatus>()
      .default("unread")
      .notNull(),
    actions: jsonb("actions").$type<NotificationAction[]>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  // Every query is "this user's notifications, newest first".
  (table) => [
    index("notification_user_id_created_at_idx").on(
      table.userId,
      table.createdAt
    ),
    check(
      "notification_status_check",
      sql`${table.status} in ('unread', 'read')`
    ),
  ]
);
