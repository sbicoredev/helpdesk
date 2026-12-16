import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { asServer } from "~/server/db/client";

import type { SubmitTicketInput } from "../schemas";

/**
 * Anonymous visitors have no session and no table access. Everything they may
 * do is one of the `private` functions that `app_server` is allowed to run
 * (supabase/migrations/*_ticket_intake.sql).
 */

const workspaceRow = z.object({ name: z.string() });

/** The company behind a public page, or null for an address nobody has. */
export async function findPublicWorkspace(slug: string) {
  const { rows } = await asServer((db) =>
    db.execute(sql`select * from private.get_public_workspace(${slug})`)
  );
  const [row] = rows;
  return row ? workspaceRow.parse(row) : null;
}

export async function insertTicket({
  slug,
  name,
  email,
  subject,
  message,
}: SubmitTicketInput) {
  await asServer((db) =>
    db.execute(
      sql`select private.submit_ticket(${slug}, ${name}, ${email}, ${subject}, ${message})`
    )
  );
}
