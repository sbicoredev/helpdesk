import "server-only";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { profiles } from "~/features/auth/server/db-schema";
import type { Tx } from "~/server/db/client";

import { INVITABLE_ROLES } from "../types";
import { invitations, memberships, organizations } from "./db-schema";

/**
 * Queries only. They run inside `withRls`, which limits the tables to the
 * caller's own company; the `userId` and `organizationId` filters are a
 * second, independent guard.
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

/** Owner first, then admins, then agents; the longest-standing first. */
export function listMembers(tx: Tx, organizationId: string) {
  return tx
    .select({
      userId: memberships.userId,
      role: memberships.role,
      joinedAt: memberships.createdAt,
      name: profiles.name,
      email: profiles.email,
      avatarPath: profiles.avatarPath,
      avatarUrl: profiles.avatarUrl,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.userId))
    .where(eq(memberships.organizationId, organizationId))
    .orderBy(
      sql`case ${memberships.role} when 'owner' then 0 when 'admin' then 1 else 2 end`,
      asc(memberships.createdAt)
    );
}

/** Not yet accepted or revoked. Only the owner and admins can read them. */
export function listOpenInvitations(tx: Tx, organizationId: string) {
  return tx
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, organizationId),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt)
      )
    )
    .orderBy(desc(invitations.createdAt));
}

export async function findAllowedOrigins(tx: Tx, organizationId: string) {
  const [row] = await tx
    .select({ allowedOrigins: organizations.allowedOrigins })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return row?.allowedOrigins ?? [];
}

/** False when no row changed: the caller may not edit the company. */
export async function updateAllowedOrigins(
  tx: Tx,
  organizationId: string,
  allowedOrigins: string[]
) {
  const rows = await tx
    .update(organizations)
    .set({ allowedOrigins })
    .where(eq(organizations.id, organizationId))
    .returning({ id: organizations.id });
  return rows.length > 0;
}

const pendingInvitationRow = z.object({
  id: z.uuid(),
  organization_name: z.string(),
  invited_role: z.enum(INVITABLE_ROLES),
});

/** The invitations to the caller's verified address; see private.pending_invitations. */
export async function listInvitationsForMe(tx: Tx) {
  const { rows } = await tx.execute(
    sql`select * from private.pending_invitations()`
  );
  return rows.map((row) => {
    const parsed = pendingInvitationRow.parse(row);
    return {
      id: parsed.id,
      organizationName: parsed.organization_name,
      role: parsed.invited_role,
    };
  });
}
