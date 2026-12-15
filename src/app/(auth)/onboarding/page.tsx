import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CreateWorkspaceForm } from "~/features/workspaces";
import { getCurrentMembership } from "~/server/auth/get-current-membership";
import { requireSession } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Create your workspace",
};

export default async function OnboardingPage() {
  await requireSession();
  if (await getCurrentMembership()) {
    redirect("/dashboard");
  }
  return <CreateWorkspaceForm />;
}
