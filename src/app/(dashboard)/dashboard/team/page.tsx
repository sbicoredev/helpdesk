import type { Metadata } from "next";

import { Container } from "~/components/container";
import {
  InviteMemberForm,
  TeamInvitations,
  TeamMembers,
} from "~/features/workspaces";
import { getTeam } from "~/features/workspaces/server/workspace-service";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Team",
};

export default async function TeamPage() {
  const { claims, user, membership } = await requireMembership();
  const canManage = membership.role !== "agent";
  const { members, invitations } = await getTeam(
    claims,
    membership.organizationId,
    canManage
  );

  return (
    <Container className="max-w-3xl space-y-4" variant="narrow">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Team</h2>
        <p className="text-muted-foreground">
          The people who answer {membership.organizationName}&apos;s customers.
        </p>
      </div>
      {canManage ? (
        <InviteMemberForm canInviteAdmins={membership.role === "owner"} />
      ) : null}
      <TeamInvitations callerRole={membership.role} invitations={invitations} />
      <TeamMembers
        callerRole={membership.role}
        currentUserId={user.id}
        members={members}
      />
    </Container>
  );
}
