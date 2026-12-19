import { NextResponse } from "next/server";

import { clientEnv } from "~/env/client";
import { serverEnv } from "~/env/server";
import {
  presenceRequestSchema,
  presenceTicketIdSchema,
} from "~/features/presence/schemas";
import { reportPresence } from "~/features/presence/server/presence-service";
import { getCurrentMembership } from "~/server/auth/get-current-membership";
import { getCurrentSession } from "~/server/auth/get-current-session";
import { getPresenceRateLimit } from "~/server/rate-limit/policies";
import { rateLimitResponse } from "~/server/rate-limit/respond";

const answer = (body: unknown, status: number) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

/**
 * An open ticket calls this about every ten seconds: it says "I am looking at
 * this ticket" (and whether I have started a reply), and gets back who else is
 * and when the ticket last changed. Outside the proxy matcher, so it limits
 * itself, once per call and per member.
 *
 * The call carries the session cookie and writes, so only this app's own pages
 * may make it: the browser always sends `Origin` on a POST, and anything else
 * is refused before the session is read.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  if (
    request.headers.get("origin") !==
    new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin
  ) {
    return answer({ error: "forbidden" }, 403);
  }
  const session = await getCurrentSession();
  if (!session) {
    return answer({ error: "unauthorized" }, 401);
  }
  if (serverEnv.RATE_LIMIT_ENABLED) {
    const blocked = await rateLimitResponse(
      getPresenceRateLimit(),
      session.user.id
    );
    if (blocked) {
      return blocked;
    }
  }
  const membership = await getCurrentMembership();
  if (!membership) {
    return answer({ error: "forbidden" }, 403);
  }
  const ticketId = presenceTicketIdSchema.safeParse((await params).ticketId);
  if (!ticketId.success) {
    return answer({ error: "not_found" }, 404);
  }
  const body = presenceRequestSchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!body.success) {
    return answer({ error: "invalid_request" }, 400);
  }
  const presence = await reportPresence(
    session.claims,
    membership.organizationId,
    ticketId.data,
    body.data.isReplying
  );
  if (!presence) {
    return answer({ error: "not_found" }, 404);
  }
  return answer(presence, 200);
}
