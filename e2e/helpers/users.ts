import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { Client } from "pg";

config({ quiet: true });

export const PASSWORD = "E2eTestPassword123";

export const uniqueEmail = (tag: string) =>
  `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

type Membership = "owner" | "agent" | null;

async function createConfirmedUser(email: string, name: string) {
  const supabase = createClient(
    process.env.SUPABASE_URL ?? "",
    process.env.SUPABASE_SECRET_KEY ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error) {
    throw error;
  }
  return data.user.id;
}

/**
 * Creates a confirmed user directly, so tests can skip the sign-up screens.
 * By default the user owns a new company and can reach the dashboard. An
 * "agent" joins a company owned by someone else; `null` has no company and is
 * sent to onboarding.
 */
export async function createUser(
  tag: string,
  membership: Membership = "owner"
) {
  const email = uniqueEmail(tag);
  const userId = await createConfirmedUser(email, `E2E ${tag}`);
  if (!membership) {
    return email;
  }

  const ownerId =
    membership === "owner"
      ? userId
      : await createConfirmedUser(uniqueEmail(`${tag}-owner`), "E2E owner");
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  await db.connect();
  try {
    const { rows } = await db.query(
      "insert into app.organizations (name, slug) values ($1, $2) returning id",
      [`E2E ${tag}`, `e2e-${randomUUID().slice(0, 12)}`]
    );
    const organizationId = rows[0].id;
    await db.query(
      "insert into app.memberships (user_id, organization_id, role) values ($1, $2, 'owner')",
      [ownerId, organizationId]
    );
    if (membership === "agent") {
      await db.query(
        "insert into app.memberships (user_id, organization_id, role) values ($1, $2, 'agent')",
        [userId, organizationId]
      );
    }
  } finally {
    await db.end();
  }
  return email;
}

/** Adds a confirmed user to the company that `ownerEmail` belongs to. */
export async function createTeammate(
  ownerEmail: string,
  role: "admin" | "agent",
  tag: string
) {
  const email = uniqueEmail(tag);
  const userId = await createConfirmedUser(email, `E2E ${tag}`);
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  await db.connect();
  try {
    await db.query(
      `insert into app.memberships (user_id, organization_id, role)
       select $1, m.organization_id, $2
       from app.memberships m
       join app.profiles p on p.id = m.user_id
       where p.email = $3`,
      [userId, role, ownerEmail]
    );
  } finally {
    await db.end();
  }
  return email;
}

/**
 * Opens a page and waits for React to hydrate. Text typed before that is thrown
 * away when the form's state takes over.
 */
export async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

export async function signIn(
  page: Page,
  email: string,
  password = PASSWORD,
  destination = "/dashboard"
) {
  await open(page, "/signin");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(destination);
}
