import "server-only";

import { eq } from "drizzle-orm";

import type { Tx } from "~/server/db/client";

import { memberships, organizations } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits both tables to the
 * caller's own company; the `userId` filter is a second, independent guard.
 */

export async function findMembership(tx: Tx, userId: string) {
  const [row] = await tx
    .select({
      organizationId: memberships.organizationId,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
    .limit(1);
  return row ?? null;
}
