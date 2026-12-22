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

test("the list shows where each target stands and filters and sorts by overdue", async ({
  page,
}) => {
  const owner = await createUser("targets-overdue");
  const slug = await workspaceSlugOf(owner);
  await createTicket(slug, { subject: "Fresh one" });
  await createTicket(slug, { subject: "Late one" });
  await queryDb(
    `update app.tickets set first_response_due_at = now() - interval '2 hours'
     where subject = 'Late one'`
  );
  await createTicket(slug, { subject: "Newest one" });

  await signIn(page, owner);
  await open(page, "/dashboard/tickets");
  const late = page.getByRole("row", { name: /Late one/u });
  await expect(late).toContainText("Missed by 2 h");
  await expect(late).toContainText("left");
  await expect(page.getByRole("row", { name: /Fresh one/u })).not.toContainText(
    "Missed"
  );

  await page.getByRole("link", { name: "Overdue" }).click();
  await expect(page).toHaveURL("/dashboard/tickets?targets=overdue");
  await expect(page.getByRole("row", { name: /Late one/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Fresh one/u })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Newest one/u })).toHaveCount(0);

  await page.getByRole("link", { name: "Any", exact: true }).first().click();
  await expect(page).toHaveURL("/dashboard/tickets");
  await page.getByRole("link", { name: "Due soonest" }).click();
  await expect(page).toHaveURL("/dashboard/tickets?sort=due");
  const subjects = page.getByRole("row").filter({ hasText: "one" });
  await expect(subjects.first()).toContainText("Late one");

  await page
    .getByRole("row", { name: /Late one/u })
    .getByRole("link")
    .click();
  await expect(page.getByText("Missed by 2 h").first()).toBeVisible();
});

test("the scheduled job tells staff about a missed target once", async ({
  page,
  request,
}) => {
  const secret = process.env.JOB_SECRET;
  expect(secret, "JOB_SECRET must be in .env for the e2e run").toBeTruthy();
  const owner = await createUser("targets-notice");
  const slug = await workspaceSlugOf(owner);
  await createTicket(slug, { subject: "Gone quiet" });
  await queryDb(
    `update app.tickets set first_response_due_at = now() - interval '1 minute'
     where subject = 'Gone quiet'`
  );
  const run = () =>
    request.post("/api/jobs/scheduled", {
      headers: { authorization: `Bearer ${secret}` },
    });
  const notices = async () =>
    (
      await queryDb<{ count: number }>(
        `select count(*)::int as count from app.notifications n
         join app.profiles p on p.id = n.user_id
         where p.email = $1 and n.title like 'First reply overdue%'`,
        [owner]
      )
    )[0]?.count;

  expect((await run()).status()).toBe(200);
  expect(await notices()).toBe(1);
  expect((await run()).status()).toBe(200);
  expect(await notices()).toBe(1);

  await signIn(page, owner);
  await open(page, "/dashboard/notifications");
  await expect(page.getByText("First reply overdue on #1")).toBeVisible();
});
