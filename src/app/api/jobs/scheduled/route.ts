import { NextResponse } from "next/server";

import { serverEnv } from "~/env/server";
import { removeUnusedUploads } from "~/features/attachments/server/remove-unused-uploads";
import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { deleteStaleViewers } from "~/features/presence/server/delete-stale-viewers";
import { notifyMissedTargets } from "~/features/response-targets/server/notify-missed-targets";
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
  // Independent jobs: one failing must not stop the others.
  const [emails, targets, viewers, uploads] = await Promise.allSettled([
    deliverDueEmails(),
    notifyMissedTargets(),
    deleteStaleViewers(),
    removeUnusedUploads(),
  ]);
  if (
    emails.status === "rejected" ||
    targets.status === "rejected" ||
    viewers.status === "rejected" ||
    uploads.status === "rejected"
  ) {
    for (const result of [emails, targets, viewers, uploads]) {
      if (result.status === "rejected") {
        reportError(result.reason, { scope: "scheduled-jobs" });
      }
    }
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json(
    {
      emails: emails.value,
      targets: targets.value,
      viewers: viewers.value,
      uploads: uploads.value,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
