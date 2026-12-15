export const WORKSPACE_ROLES = ["owner", "admin", "agent"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export type Membership = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: WorkspaceRole;
};
