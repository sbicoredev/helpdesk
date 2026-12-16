import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { asServer } from "~/server/db/client";

import { EMAIL_KINDS } from "../types";

/**
 * The outbox is reachable only through three `private` functions that
 * app_server may run (see the email_outbox_security migration). There is no
 * table access here to get wrong.
 */

type ClaimedBase = {
  id: string;
  recipient: string;
  attempts: number;
  organizationName: string;
};

/**
 * A ticket confirmation arrives with the one thing the mail needs that only the
 * database knows: the link token, made when the mail was handed out.
 */
export type ClaimedEmail =
  | (ClaimedBase & { kind: "invitation" })
  | (ClaimedBase & {
      kind: "ticket_confirmation";
      ticketNumber: number;
      linkToken: string;
    });

const claimedRowSchema = z.object({
  id: z.uuid(),
  kind: z.enum(EMAIL_KINDS),
  recipient: z.string(),
  attempts: z.number().int(),
  organization_name: z.string(),
  ticket_number: z.number().int().nullable(),
  link_token: z.string().nullable(),
});

export async function claimDueEmails(limit: number): Promise<ClaimedEmail[]> {
  const { rows } = await asServer((db) =>
    db.execute(sql`select * from private.claim_due_emails(${limit})`)
  );
  return rows.map((row) => {
    const parsed = claimedRowSchema.parse(row);
    const base = {
      id: parsed.id,
      recipient: parsed.recipient,
      attempts: parsed.attempts,
      organizationName: parsed.organization_name,
    };
    if (parsed.kind === "invitation") {
      return { ...base, kind: parsed.kind };
    }
    if (parsed.ticket_number === null || parsed.link_token === null) {
      throw new Error("A ticket confirmation was handed out without its link.");
    }
    return {
      ...base,
      kind: parsed.kind,
      ticketNumber: parsed.ticket_number,
      linkToken: parsed.link_token,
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
