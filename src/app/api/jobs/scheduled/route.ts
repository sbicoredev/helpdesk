import { NextResponse } from "next/server";

import { serverEnv } from "~/env/server";
import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { reportError } from "~/lib/error-reporter";
import { isAuthorizedJob } from "~/server/job-auth";

/**
 * Called every minute by the database (pg_cron through pg_net, see the
 * scheduled_work migration). The secret is the only credential: there is no
 * session here. Outside the proxy matcher, and deliberately not rate limited:
 * a request without the secret costs one hash comparison and nothing else,
 * and the secret is too long to guess.
 */
export async function POST(request: Request) {
  if (
    !isAuthorizedJob(request.headers.get("authorization"), serverEnv.JOB_SECRET)
  ) {
    return new NextResponse(null, { status: 401 });
  }
  try {
    const emails = await deliverDueEmails();
    return NextResponse.json(
      { emails },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    reportError(error, { scope: "scheduled-jobs" });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
