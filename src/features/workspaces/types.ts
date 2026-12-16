export const WORKSPACE_ROLES = ["owner", "admin", "agent"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  agent: "Agent",
};

/** Roles an invitation can grant: there is one owner, who creates the company. */
export const INVITABLE_ROLES = ["admin", "agent"] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export type Membership = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: WorkspaceRole;
};

export type TeamMember = {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: WorkspaceRole;
  joinedAt: Date;
};

export type TeamInvitation = {
  id: string;
  email: string;
  role: InvitableRole;
  expiresAt: Date;
};

/** An invitation to the signed-in user, who is in no company yet. */
export type PendingInvitation = {
  id: string;
  organizationName: string;
  role: InvitableRole;
};
