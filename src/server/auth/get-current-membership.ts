import "server-only";

import { cache } from "react";

import { getMembership } from "~/features/workspaces/server/workspace-service";

import { getCurrentSession } from "./get-current-session";

/**
 * The signed-in user's company and role, or null when they have none yet (or
 * no valid session). Read under RLS, so a revoked session finds nothing.
 */
export const getCurrentMembership = cache(async () => {
  const auth = await getCurrentSession();
  return auth ? getMembership(auth.claims) : null;
});
