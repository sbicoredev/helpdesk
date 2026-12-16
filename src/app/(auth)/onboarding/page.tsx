import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CreateWorkspaceForm, JoinInvitations } from "~/features/workspaces";
import { getPendingInvitations } from "~/features/workspaces/server/workspace-service";
import { getCurrentMembership } from "~/server/auth/get-current-membership";
import { requireSession } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Create your workspace",
};

export default async function OnboardingPage() {
  const { claims } = await requireSession();
  if (await getCurrentMembership()) {
    redirect("/dashboard");
  }
  const invitations = await getPendingInvitations(claims);
  return (
    <>
      {invitations.length > 0 ? (
        <JoinInvitations invitations={invitations} />
      ) : null}
      <CreateWorkspaceForm />
    </>
  );
}
