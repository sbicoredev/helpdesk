import "server-only";

import { and, count, desc, eq } from "drizzle-orm";

import type { Tx } from "~/server/db/client";

import { notification } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, so RLS already limits them to the
 * signed-in user. The explicit `userId` filters are a second, independent guard.
 */

export type NotificationRow = typeof notification.$inferSelect;

export function listByUser(tx: Tx, userId: string, limit: number) {
  return tx
    .select()
    .from(notification)
    .where(eq(notification.userId, userId))
    .orderBy(desc(notification.createdAt))
    .limit(limit);
}

export async function countUnread(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ value: count() })
    .from(notification)
    .where(
      and(eq(notification.userId, userId), eq(notification.status, "unread"))
    );
  return row?.value ?? 0;
}

export function markRead(tx: Tx, userId: string, id: string) {
  return tx
    .update(notification)
    .set({ status: "read" })
    .where(and(eq(notification.userId, userId), eq(notification.id, id)))
    .returning({ id: notification.id });
}

export function markAllRead(tx: Tx, userId: string) {
  return tx
    .update(notification)
    .set({ status: "read" })
    .where(
      and(eq(notification.userId, userId), eq(notification.status, "unread"))
    );
}

export function remove(tx: Tx, userId: string, id: string) {
  return tx
    .delete(notification)
    .where(and(eq(notification.userId, userId), eq(notification.id, id)))
    .returning({ id: notification.id });
}
