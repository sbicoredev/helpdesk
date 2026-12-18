import { expect, test } from "@playwright/test";

import { createTicket, queryDb, workspaceSlugOf } from "./helpers/database";
import { createTeammate, createUser, open, signIn } from "./helpers/users";

const settings = "/dashboard/settings/workspace";

const targetSeconds = (slug: string) =>
  queryDb<{ subject: string; first: number; resolution: number }>(
    `select t.subject, t.first_response_target_seconds as first,
            t.resolution_target_seconds as resolution
     from app.tickets t join app.organizations o on o.id = t.organization_id
     where o.slug = $1 order by t.number`,
    [slug]
  );

test("an owner changes a target, and only tickets filed afterwards use it", async ({
  page,
}) => {
  const owner = await createUser("targets-owner");
  const slug = await workspaceSlugOf(owner);
  await createTicket(slug, { subject: "Filed before" });

  await signIn(page, owner);
  await open(page, settings);
  const firstReply = page.getByRole("spinbutton", {
    name: "Normal: first reply, in minutes",
  });
  await expect(firstReply).toHaveValue("480");
  await firstReply.fill("90");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(page.getByText("Response targets saved.")).toBeVisible();

  await page.reload();
  await expect(firstReply).toHaveValue("90");

  await createTicket(slug, { subject: "Filed after" });
  expect(await targetSeconds(slug)).toEqual([
    { subject: "Filed before", first: 28_800, resolution: 259_200 },
    { subject: "Filed after", first: 5400, resolution: 259_200 },
  ]);
});

test("a first reply cannot be due after the resolution", async ({ page }) => {
  const owner = await createUser("targets-invalid");
  await signIn(page, owner);
  await open(page, settings);

  await page
    .getByRole("spinbutton", { name: "Urgent: first reply, in minutes" })
    .fill("500");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(
    page.getByText("The first reply cannot be due after the resolution")
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: "Urgent: first reply, in minutes" })
  ).toHaveValue("60");
});

test("admins can edit the targets and agents do not see them", async ({
  page,
}) => {
  const owner = await createUser("targets-roles");
  const admin = await createTeammate(owner, "admin", "targets-admin");
  const agent = await createTeammate(owner, "agent", "targets-agent");

  await signIn(page, admin);
  await open(page, settings);
  await expect(page.getByText("Response targets").first()).toBeVisible();
  await page
    .getByRole("spinbutton", { name: "Low: resolution, in minutes" })
    .fill("5000");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(page.getByText("Response targets saved.")).toBeVisible();
  await page.context().clearCookies();

  await signIn(page, agent);
  await open(page, settings);
  await expect(page.getByText("Company name")).toBeVisible();
  await expect(page.getByText("Response targets")).toHaveCount(0);
});
