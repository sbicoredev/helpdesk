import { expect, test } from "@playwright/test";

import {
  getLatestMessageFor,
  getLatestOtpFor,
  SUBJECT,
} from "./helpers/mailpit";
import {
  createTeammate,
  createUser,
  open,
  PASSWORD,
  signIn,
  uniqueEmail,
} from "./helpers/users";

test("invite someone by email, who signs up and joins the company", async ({
  page,
  browser,
}) => {
  const invitee = uniqueEmail("invitee");

  await signIn(page, await createUser("inviter"));

  await test.step("the owner sends an invitation", async () => {
    await open(page, "/dashboard/team");
    await page.locator('input[name="email"]').fill(invitee);
    await page.getByRole("button", { name: "Send invitation" }).click();
    await expect(
      page.getByText(`Invitation sent to ${invitee}.`)
    ).toBeVisible();
    await expect(page.getByText("Waiting to join")).toBeVisible();
    await expect(page.getByText(invitee, { exact: true })).toBeVisible();
  });

  await test.step("the same address cannot be invited twice", async () => {
    await page.locator('input[name="email"]').fill(invitee);
    await page.getByRole("button", { name: "Send invitation" }).click();
    await expect(
      page.getByText("That address has already been invited.")
    ).toBeVisible();
  });

  const mail = await getLatestMessageFor(invitee, SUBJECT.invitation);
  expect(mail.Text).toContain("E2E inviter");
  expect(mail.Text).toContain("/onboarding");

  const context = await browser.newContext();
  const joiner = await context.newPage();

  await test.step("the invitee signs up with that address", async () => {
    await open(joiner, "/signup");
    await joiner.locator('input[name="name"]').fill("E2E Invitee");
    await joiner.locator('input[name="email"]').fill(invitee);
    await joiner.locator('input[name="password"]').fill(PASSWORD);
    await joiner.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await joiner.locator('button[type="submit"]').click();
    await expect(joiner).toHaveURL("/verify-email");
    await joiner.waitForLoadState("networkidle");
    await joiner
      .locator('[data-slot="input-otp"]')
      .fill(await getLatestOtpFor(invitee, SUBJECT.signUp));
    await joiner.locator('button[type="submit"]').click();
    await expect(joiner).toHaveURL("/onboarding");
  });

  await test.step("onboarding offers the invitation, and joining opens the dashboard", async () => {
    await expect(joiner.getByText("You have been invited")).toBeVisible();
    await expect(
      joiner.getByText("E2E inviter", { exact: true })
    ).toBeVisible();
    await joiner.getByRole("button", { name: "Join" }).click();
    await expect(joiner).toHaveURL("/dashboard");
  });

  await test.step("the new agent sees the team but cannot invite", async () => {
    await open(joiner, "/dashboard/team");
    await expect(
      joiner.getByRole("main").getByText("E2E Invitee")
    ).toBeVisible();
    await expect(
      joiner.getByText("E2E inviter", { exact: true })
    ).toBeVisible();
    await expect(
      joiner.getByRole("button", { name: "Send invitation" })
    ).toHaveCount(0);
  });

  await test.step("the invitation is gone from the owner's list", async () => {
    await open(page, "/dashboard/team");
    await expect(page.getByText("Waiting to join")).toHaveCount(0);
  });

  await context.close();
});

test("an invitation can be revoked", async ({ page }) => {
  const invitee = uniqueEmail("revoked");
  await signIn(page, await createUser("revoker"));
  await open(page, "/dashboard/team");

  await page.locator('input[name="email"]').fill(invitee);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText("Waiting to join")).toBeVisible();

  await page
    .getByRole("button", { name: `Revoke the invitation to ${invitee}` })
    .click();
  await expect(
    page.getByText(`Invitation to ${invitee} revoked.`)
  ).toBeVisible();
  await expect(page.getByText("Waiting to join")).toHaveCount(0);
});

test("an agent sees the team without the invitation form", async ({ page }) => {
  await signIn(page, await createUser("staff-team", "agent"));
  await open(page, "/dashboard/team");
  await expect(page.getByText("Members", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send invitation" })
  ).toHaveCount(0);
});

test("the owner changes a role and removes a member", async ({
  page,
  browser,
}) => {
  const owner = await createUser("manager");
  const teammate = await createTeammate(owner, "agent", "teammate");

  const context = await browser.newContext();
  const member = await context.newPage();
  await signIn(member, teammate);

  await signIn(page, owner);
  await open(page, "/dashboard/team");
  const row = page.getByRole("listitem").filter({ hasText: teammate });
  const actions = row.getByRole("button", { name: "Actions for E2E teammate" });

  await test.step("there is no menu on the owner's own row", async () => {
    await expect(
      page.getByRole("button", { name: /^Actions for/u })
    ).toHaveCount(1);
  });

  await test.step("promote and demote", async () => {
    await actions.click();
    await page.getByRole("menuitem", { name: "Make admin" }).click();
    await expect(page.getByText("E2E teammate is now an admin.")).toBeVisible();
    await expect(row.getByText("Admin", { exact: true })).toBeVisible();

    await actions.click();
    await page.getByRole("menuitem", { name: "Make agent" }).click();
    await expect(row.getByText("Agent", { exact: true })).toBeVisible();
  });

  await test.step("removal asks first", async () => {
    await actions.click();
    await page.getByRole("menuitem", { name: "Remove from workspace" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(row).toBeVisible();

    await actions.click();
    await page.getByRole("menuitem", { name: "Remove from workspace" }).click();
    await page.getByRole("button", { name: "Remove member" }).click();
    await expect(page.getByText("E2E teammate was removed.")).toBeVisible();
    await expect(row).toHaveCount(0);
  });

  await test.step("the removed member is sent to onboarding", async () => {
    await member.goto("/dashboard");
    await expect(member).toHaveURL("/onboarding");
  });

  await context.close();
});

test("an admin can only remove agents", async ({ page }) => {
  const owner = await createUser("boss");
  const admin = await createTeammate(owner, "admin", "lead");
  await createTeammate(owner, "admin", "peer");
  await createTeammate(owner, "agent", "junior");

  await signIn(page, admin);
  await open(page, "/dashboard/team");

  await expect(page.getByRole("button", { name: /^Actions for/u })).toHaveCount(
    1
  );
  await page.getByRole("button", { name: "Actions for E2E junior" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Remove from workspace" })
  ).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Make/u })).toHaveCount(0);
});
