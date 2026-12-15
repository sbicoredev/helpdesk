export const WORKSPACE_ROLES = ["owner", "admin", "agent"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
