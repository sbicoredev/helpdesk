import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";

import { withRls } from "~/server/db/client";

import type { PresenceResponse } from "../schemas";
import {
  findTicketUpdatedAt,
  listOtherViewers,
  recordViewer,
} from "./repository";

/**
 * Records that the signed-in member has the ticket open, and answers who else
 * does and when the ticket last changed. Null when the ticket is not in the
 * caller's company: another company's ticket looks exactly like a missing one,
 * and nothing is written for it.
 */
export function reportPresence(
  claims: JwtPayload,
  organizationId: string,
  ticketId: string,
  isReplying: boolean
): Promise<PresenceResponse | null> {
  return withRls(claims, async (tx) => {
    const updatedAt = await findTicketUpdatedAt(tx, organizationId, ticketId);
    if (!updatedAt) {
      return null;
    }
    await recordViewer(
      tx,
      { organizationId, ticketId, userId: claims.sub },
      isReplying
    );
    const viewers = await listOtherViewers(
      tx,
      organizationId,
      ticketId,
      claims.sub
    );
    return { viewers, updatedAt: updatedAt.toISOString() };
  });
}
