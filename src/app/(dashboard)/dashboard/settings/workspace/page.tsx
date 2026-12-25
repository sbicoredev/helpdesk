import type { Metadata } from "next";

import { ResponseTargetsForm } from "~/features/response-targets";
import { getResponseTargets } from "~/features/response-targets/server/response-targets-service";
import { AllowedOriginsForm, WorkspaceSettings } from "~/features/workspaces";
import { getAllowedOrigins } from "~/features/workspaces/server/workspace-service";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Workspace",
};

export default async function WorkspaceSettingsPage() {
  const { claims, membership } = await requireMembership();
  // The owner and admins; agents only read what is above.
  const canEdit = membership.role !== "agent";
  const [targets, allowedOrigins] = canEdit
    ? await Promise.all([
        getResponseTargets(claims, membership.organizationId),
        getAllowedOrigins(claims, membership.organizationId),
      ])
    : [[], []];
  return (
    <div className="faded-bottom h-full w-full overflow-y-auto scroll-smooth pe-4 pb-12 pt-px">
      <div className="-mx-1 space-y-4 px-1.5 lg:max-w-xl">
        <WorkspaceSettings membership={membership} />
        {canEdit ? (
          <>
            <ResponseTargetsForm targets={targets} />
            <AllowedOriginsForm
              origins={allowedOrigins}
              slug={membership.organizationSlug}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
