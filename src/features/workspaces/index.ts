// Client-safe exports only. Server code imports from
// "~/features/workspaces/server/workspace-service" directly so it never ends
// up in a client bundle through this barrel.
// biome-ignore lint/performance/noBarrelFile: the feature's public API; deep imports are the exception, see README "Adding a new feature".
export { CreateWorkspaceForm } from "./components/create-workspace-form";
export { WorkspaceSettings } from "./components/workspace-settings";
export type { Membership, WorkspaceRole } from "./types";
