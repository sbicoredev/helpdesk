import type { Metadata } from "next";

import { WorkspaceSettings } from "~/features/workspaces";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Workspace",
};

export default async function WorkspaceSettingsPage() {
  const { membership } = await requireMembership();
  return (
    <div className="faded-bottom h-full w-full overflow-y-auto scroll-smooth pe-4 pb-12">
      <div className="-mx-1 px-1.5 lg:max-w-xl">
        <WorkspaceSettings membership={membership} />
      </div>
    </div>
  );
}
