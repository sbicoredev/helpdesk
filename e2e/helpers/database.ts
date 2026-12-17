import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { Client } from "pg";

config({ quiet: true });

/** Runs one statement as the database owner, which bypasses RLS. */
export async function queryDb<Row extends object = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
) {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  await db.connect();
  try {
    const { rows } = await db.query(text, params);
    return rows as Row[];
  } finally {
    await db.end();
  }
}

/** A company with nobody in it: enough for the pages customers see. */
export async function createWorkspaceRow(tag: string) {
  const name = `E2E ${tag}`;
  const slug = `e2e-${randomUUID().slice(0, 12)}`;
  await queryDb("insert into app.organizations (name, slug) values ($1, $2)", [
    name,
    slug,
  ]);
  return { name, slug };
}

/** The public page address of the company `email` belongs to. */
export async function workspaceSlugOf(email: string) {
  const [row] = await queryDb<{ slug: string }>(
    `select o.slug from app.organizations o
     join app.memberships m on m.organization_id = o.id
     join app.profiles p on p.id = m.user_id
     where p.email = $1`,
    [email]
  );
  if (!row) {
    throw new Error(`${email} is not in a company.`);
  }
  return row.slug;
}

/** Files a ticket the way the public form does, and returns its id. */
export async function createTicket(
  slug: string,
  { subject, message = "First message." }: { subject: string; message?: string }
) {
  await queryDb("select private.submit_ticket($1, $2, $3, $4, $5)", [
    slug,
    "Pat Customer",
    `pat-${randomUUID().slice(0, 8)}@example.test`,
    subject,
    message,
  ]);
  const [row] = await queryDb<{ id: string }>(
    `select t.id from app.tickets t
     join app.organizations o on o.id = t.organization_id
     where o.slug = $1 order by t.number desc limit 1`,
    [slug]
  );
  if (!row) {
    throw new Error(`No ticket was stored for ${slug}.`);
  }
  return row.id;
}

/** Adds a message written by staff without going through the app. */
export function addStaffMessage(
  ticketId: string,
  {
    authorName,
    body,
    isInternal = false,
  }: {
    authorName: string;
    body: string;
    isInternal?: boolean;
  }
) {
  return queryDb(
    `insert into app.messages (ticket_id, organization_id, author_type, author_name, body, is_internal)
     select t.id, t.organization_id, 'agent', $2, $3, $4 from app.tickets t where t.id = $1`,
    [ticketId, authorName, body, isInternal]
  );
}
