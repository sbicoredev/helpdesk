import type { Metadata } from "next";

import { ResponseTargetsForm } from "~/features/response-targets";
import { getResponseTargets } from "~/features/response-targets/server/response-targets-service";
import { WorkspaceSettings } from "~/features/workspaces";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Workspace",
};

export default async function WorkspaceSettingsPage() {
  const { claims, membership } = await requireMembership();
  const canEditTargets = membership.role !== "agent";
  const targets = canEditTargets
    ? await getResponseTargets(claims, membership.organizationId)
    : [];
  return (
    <div className="faded-bottom h-full w-full overflow-y-auto scroll-smooth pe-4 pb-12">
      <div className="-mx-1 space-y-4 px-1.5 lg:max-w-xl">
        <WorkspaceSettings membership={membership} />
        {canEditTargets ? <ResponseTargetsForm targets={targets} /> : null}
      </div>
    </div>
  );
}
