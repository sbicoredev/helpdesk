import type { Browser } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createTicket, workspaceSlugOf } from "./helpers/database";
import { createTeammate, createUser, open, signIn } from "./helpers/users";

// The ticket page polls every 10 seconds and the list refreshes every 30, so
// these waits are longer than the default.
const POLL_WAIT = 25_000;
const LIST_WAIT = 45_000;

async function twoAgents(browser: Browser, tag: string) {
  const owner = await createUser(tag);
  const slug = await workspaceSlugOf(owner);
  const colleague = await createTeammate(owner, "agent", `${tag}-colleague`);
  const ticketId = await createTicket(slug, { subject: "Shared ticket" });
  const second = await browser.newContext();
  return { owner, colleague, slug, ticketId, second };
}

test("an agent sees a colleague on the ticket and when they start replying", async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const { owner, colleague, ticketId, second } = await twoAgents(
    browser,
    "presence"
  );
  const other = await second.newPage();
  await signIn(page, owner);
  await signIn(other, colleague);

  await open(page, `/dashboard/tickets/${ticketId}`);
  await expect(
    page.getByText("also viewing this ticket", { exact: false })
  ).toHaveCount(0);

  await open(other, `/dashboard/tickets/${ticketId}`);
  await expect(
    page.getByText("E2E presence-colleague is also viewing this ticket.")
  ).toBeVisible({ timeout: POLL_WAIT });
  await expect(page.getByText("Check with them")).toHaveCount(0);

  await other.getByLabel("Reply to Pat Customer").fill("Looking into it.");
  await expect(
    page.getByText("E2E presence-colleague is replying.")
  ).toBeVisible({ timeout: POLL_WAIT });
  await expect(
    page.getByText("Check with them before you send yours.")
  ).toBeVisible();
  // Advice only: the composer stays usable while someone else is replying.
  await expect(page.getByRole("button", { name: "Send reply" })).toBeEnabled();

  await other.getByLabel("Reply to Pat Customer").fill("");
  await expect(
    page.getByText("E2E presence-colleague is also viewing this ticket.")
  ).toBeVisible({ timeout: POLL_WAIT });
  await expect(page.getByText("is replying")).toHaveCount(0);

  await second.close();
});

test("a thread refreshes after a colleague posts, and keeps an unsent draft", async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const { owner, colleague, ticketId, second } = await twoAgents(
    browser,
    "refresh"
  );
  const other = await second.newPage();
  await signIn(page, owner);
  await signIn(other, colleague);

  await open(page, `/dashboard/tickets/${ticketId}`);
  await page.getByLabel("Reply to Pat Customer").fill("Draft not sent yet.");
  await open(other, `/dashboard/tickets/${ticketId}`);

  await other.getByLabel("Reply to Pat Customer").fill("Try turning it off.");
  await other.getByRole("button", { name: "Send reply" }).click();
  await expect(other.getByText("Reply sent.")).toBeVisible();

  await expect(page.getByText("Try turning it off.")).toBeVisible({
    timeout: POLL_WAIT,
  });
  await expect(page.getByLabel("Reply to Pat Customer")).toHaveValue(
    "Draft not sent yet."
  );

  await second.close();
});

test("the ticket list picks up a new ticket without a reload", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const owner = await createUser("listrefresh");
  const slug = await workspaceSlugOf(owner);

  await signIn(page, owner);
  await open(page, "/dashboard/tickets");
  await expect(page.getByText("Arrived while open")).toHaveCount(0);

  await createTicket(slug, { subject: "Arrived while open" });

  await expect(
    page.getByRole("link", { name: "Arrived while open" })
  ).toBeVisible({ timeout: LIST_WAIT });
});
