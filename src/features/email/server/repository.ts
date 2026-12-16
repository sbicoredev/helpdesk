import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { asServer } from "~/server/db/client";

import type { EmailKind } from "../types";
import { EMAIL_KINDS } from "../types";

/**
 * The outbox is reachable only through three `private` functions that
 * app_server may run (see the email_outbox_security migration). There is no
 * table access here to get wrong.
 */

export type ClaimedEmail = {
  id: string;
  kind: EmailKind;
  recipient: string;
  attempts: number;
  organizationName: string;
};

const claimedRowSchema = z.object({
  id: z.uuid(),
  kind: z.enum(EMAIL_KINDS),
  recipient: z.string(),
  attempts: z.number().int(),
  organization_name: z.string(),
});

export async function claimDueEmails(limit: number): Promise<ClaimedEmail[]> {
  const { rows } = await asServer((db) =>
    db.execute(sql`select * from private.claim_due_emails(${limit})`)
  );
  return rows.map((row) => {
    const parsed = claimedRowSchema.parse(row);
    return {
      id: parsed.id,
      kind: parsed.kind,
      recipient: parsed.recipient,
      attempts: parsed.attempts,
      organizationName: parsed.organization_name,
    };
  });
}

export async function markEmailSent(id: string) {
  await asServer((db) =>
    db.execute(sql`select private.mark_email_sent(${id}::uuid)`)
  );
}

export async function markEmailFailed(id: string, reason: string) {
  await asServer((db) =>
    db.execute(sql`select private.mark_email_failed(${id}::uuid, ${reason})`)
  );
}
