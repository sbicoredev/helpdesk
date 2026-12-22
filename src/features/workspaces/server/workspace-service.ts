import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { avatarSrc } from "~/lib/avatar";
import { reportError } from "~/lib/error-reporter";
import { ActionError } from "~/server/actions/action-error";
import type { Tx } from "~/server/db/client";
import { withRls } from "~/server/db/client";
import { removeTicketFiles } from "~/server/storage/ticket-files";

import type {
  ChangeMemberRoleInput,
  CreateWorkspaceInput,
  InviteMemberInput,
} from "../schemas";
import type {
  Membership,
  PendingInvitation,
  TeamInvitation,
  TeamMember,
} from "../types";
import { toCreateWorkspaceError } from "./create-workspace-error";
// biome-ignore lint/performance/noNamespaceImport: repository functions read as `repository.x()` at call sites, which keeps the data-access layer visible.
import * as repository from "./repository";
import type { TeamOperation } from "./team-error";
import { toTeamError } from "./team-error";

export function getMembership(claims: JwtPayload): Promise<Membership | null> {
  return withRls(claims, (tx) => repository.findMembership(tx, claims.sub));
}

export async function createWorkspace(
  claims: JwtPayload,
  { name, slug }: CreateWorkspaceInput
) {
  try {
    await withRls(claims, (tx) =>
      tx.execute(sql`select private.create_workspace(${name}, ${slug})`)
    );
  } catch (error) {
    throw toCreateWorkspaceError(error) ?? error;
  }
}

export function getAllowedOrigins(claims: JwtPayload, organizationId: string) {
  return withRls(claims, (tx) =>
    repository.findAllowedOrigins(tx, organizationId)
  );
}

/** The database lets only the owner and admins change the list. */
export async function saveAllowedOrigins(
  claims: JwtPayload,
  organizationId: string,
  origins: string[]
) {
  const saved = await withRls(claims, (tx) =>
    repository.updateAllowedOrigins(tx, organizationId, origins)
  );
  if (!saved) {
    throw new ActionError("Only the owner and admins can change this list.");
  }
}

/** The most objects Storage removes in one request. */
const REMOVE_BATCH_SIZE = 1000;

const filePathsSchema = z.array(z.string());

/**
 * The company's rows are gone by now, so a failure cannot be retried from them.
 * It is reported, with the folder that is left behind, and nothing more.
 */
async function removeWorkspaceFiles(paths: string[]) {
  const batches = Array.from(
    { length: Math.ceil(paths.length / REMOVE_BATCH_SIZE) },
    (_, index) =>
      paths.slice(index * REMOVE_BATCH_SIZE, (index + 1) * REMOVE_BATCH_SIZE)
  );
  await Promise.all(
    batches.map((batch) =>
      removeTicketFiles(batch).catch((error) =>
        reportError(error, {
          scope: "workspace-files",
          folder: batch[0]?.split("/")[0],
        })
      )
    )
  );
}

/**
 * The database refuses anyone but the owner; the name is a guard against a slip.
 * Deleting hands back where the files are, which only then are removed.
 */
export async function deleteWorkspace(
  claims: JwtPayload,
  organizationName: string,
  confirmName: string
) {
  if (confirmName.trim() !== organizationName) {
    throw new ActionError("Type the workspace name exactly to confirm.");
  }
  const { rows } = await withRls(claims, (tx) =>
    tx.execute(sql`select private.delete_workspace() as paths`)
  );
  await removeWorkspaceFiles(filePathsSchema.parse(rows[0]?.paths));
}

/** Runs a team function and turns the failures a person can fix into messages. */
async function runTeamFunction(
  claims: JwtPayload,
  operation: TeamOperation,
  run: (tx: Tx) => Promise<unknown>
) {
  try {
    await withRls(claims, run);
  } catch (error) {
    throw toTeamError(error, operation) ?? error;
  }
}

/** Invitations are read only by the owner and admins, so agents get none. */
export function getTeam(
  claims: JwtPayload,
  organizationId: string,
  canManage: boolean
): Promise<{ members: TeamMember[]; invitations: TeamInvitation[] }> {
  return withRls(claims, async (tx) => {
    const [members, invitations] = await Promise.all([
      repository.listMembers(tx, organizationId),
      canManage ? repository.listOpenInvitations(tx, organizationId) : [],
    ]);
    return {
      members: members.map((member) => ({
        userId: member.userId,
        name: member.name,
        email: member.email,
        image: avatarSrc(member),
        role: member.role,
        joinedAt: member.joinedAt,
      })),
      invitations,
    };
  });
}

/** Writes the invitation and its mail together; the caller sends the mail. */
export function inviteMember(
  claims: JwtPayload,
  { email, role }: InviteMemberInput
) {
  return runTeamFunction(claims, "invite", (tx) =>
    tx.execute(sql`select private.invite_member(${email}, ${role})`)
  );
}

export function revokeInvitation(claims: JwtPayload, invitationId: string) {
  return runTeamFunction(claims, "revoke", (tx) =>
    tx.execute(sql`select private.revoke_invitation(${invitationId}::uuid)`)
  );
}

export function changeMemberRole(
  claims: JwtPayload,
  { userId, role }: ChangeMemberRoleInput
) {
  return runTeamFunction(claims, "changeRole", (tx) =>
    tx.execute(sql`select private.change_member_role(${userId}::uuid, ${role})`)
  );
}

export function removeMember(claims: JwtPayload, userId: string) {
  return runTeamFunction(claims, "remove", (tx) =>
    tx.execute(sql`select private.remove_member(${userId}::uuid)`)
  );
}

export function acceptInvitation(claims: JwtPayload, invitationId: string) {
  return runTeamFunction(claims, "accept", (tx) =>
    tx.execute(sql`select private.accept_invitation(${invitationId}::uuid)`)
  );
}

export function getPendingInvitations(
  claims: JwtPayload
): Promise<PendingInvitation[]> {
  return withRls(claims, (tx) => repository.listInvitationsForMe(tx));
}
