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
