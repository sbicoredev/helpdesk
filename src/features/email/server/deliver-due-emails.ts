import "server-only";

import { reportError } from "~/lib/error-reporter";

import type { ClaimedEmail } from "./repository";
import { claimDueEmails, markEmailFailed, markEmailSent } from "./repository";
import { renderEmail } from "./templates";
import { EmailSendError, sendEmail } from "./transport";

// Small enough to finish well inside a serverless function's time limit.
const BATCH_SIZE = 20;
const MAX_CAUSE_CODE_LENGTH = 40;

/** A short reason without the address or the provider's message. */
function describeFailure(error: unknown) {
  if (!(error instanceof Error)) {
    return "unknown error";
  }
  if (error instanceof EmailSendError) {
    return error.message;
  }
  const code = (error.cause as { code?: unknown } | undefined)?.code;
  return typeof code === "string"
    ? `${error.name} ${code.slice(0, MAX_CAUSE_CODE_LENGTH)}`
    : error.name;
}

async function deliver(email: ClaimedEmail) {
  try {
    await sendEmail(renderEmail(email));
  } catch (error) {
    reportError(error, {
      scope: "email-delivery",
      emailId: email.id,
      attempt: email.attempts,
    });
    await markEmailFailed(email.id, describeFailure(error));
    return false;
  }
  // Outside the try: once the provider has accepted the message it must never
  // be recorded as failed because the bookkeeping went wrong. The lease then
  // runs out and the mail is sent again, which is the at-least-once rule.
  await markEmailSent(email.id);
  return true;
}

/**
 * Sends the mail that is due. Called right after a request that queued some
 * and, as a safety net for everything that failed or was missed, once a minute
 * by the scheduled job.
 */
export async function deliverDueEmails() {
  const due = await claimDueEmails(BATCH_SIZE);
  const results = await Promise.allSettled(due.map(deliver));

  let sent = 0;
  let failed = 0;
  for (const result of results) {
    if (result.status === "rejected") {
      reportError(result.reason, { scope: "email-delivery" });
      failed += 1;
    } else if (result.value) {
      sent += 1;
    } else {
      failed += 1;
    }
  }
  return { claimed: due.length, sent, failed };
}
