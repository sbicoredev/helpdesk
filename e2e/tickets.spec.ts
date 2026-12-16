import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createWorkspaceRow, queryDb } from "./helpers/database";
import { open, uniqueEmail } from "./helpers/users";

async function sendRequest(
  page: Page,
  details: { name: string; email: string; subject: string; message: string }
) {
  await page.locator('input[name="name"]').fill(details.name);
  await page.locator('input[name="email"]').fill(details.email);
  await page.locator('input[name="subject"]').fill(details.subject);
  await page.locator('textarea[name="message"]').fill(details.message);
  await page.getByRole("button", { name: "Send request" }).click();
}

test("a customer sends a request from the company's public page", async ({
  page,
}) => {
  const { name, slug } = await createWorkspaceRow("intake");
  const email = uniqueEmail("customer");

  await open(page, `/support/${slug}`);
  await expect(page.getByText(`Contact ${name}`)).toBeVisible();

  await sendRequest(page, {
    name: "Pat Customer",
    email,
    subject: "Printer on fire",
    message: "It is smoking.\n\nPlease help.",
  });
  await expect(page.getByText("Request received")).toBeVisible();

  const tickets = await queryDb<{
    number: number;
    subject: string;
    requester_email: string;
    body: string;
  }>(
    `select t.number, t.subject, t.requester_email, m.body
     from app.tickets t
     join app.messages m on m.ticket_id = t.id
     join app.organizations o on o.id = t.organization_id
     where o.slug = $1`,
    [slug]
  );
  expect(tickets).toEqual([
    {
      number: 1,
      subject: "Printer on fire",
      requester_email: email,
      body: "It is smoking.\n\nPlease help.",
    },
  ]);
});

test("an address nobody has is a 404", async ({ page }) => {
  const response = await page.goto("/support/no-such-company-here");
  expect(response?.status()).toBe(404);
});

test("a script that fills in the hidden field is told it worked and nothing is stored", async ({
  page,
}) => {
  const { slug } = await createWorkspaceRow("trap");

  await open(page, `/support/${slug}`);
  // A person cannot reach this input; a script that fills in every field can.
  await page.locator('input[name="website"]').fill("https://spam.example", {
    force: true,
  });
  await sendRequest(page, {
    name: "Bot",
    email: uniqueEmail("bot"),
    subject: "Cheap watches",
    message: "Buy now.",
  });
  await expect(page.getByText("Request received")).toBeVisible();

  const [count] = await queryDb<{ n: string }>(
    `select count(*) as n from app.tickets t
     join app.organizations o on o.id = t.organization_id where o.slug = $1`,
    [slug]
  );
  expect(count?.n).toBe("0");
});

test("twenty requests at once get twenty different, consecutive numbers", async () => {
  const { slug } = await createWorkspaceRow("race");

  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      queryDb("select private.submit_ticket($1, $2, $3, $4, $5)", [
        slug,
        `Person ${i}`,
        uniqueEmail(`race${i}`),
        `Subject ${i}`,
        "Hello",
      ])
    )
  );

  const rows = await queryDb<{ number: number }>(
    `select t.number from app.tickets t
     join app.organizations o on o.id = t.organization_id
     where o.slug = $1 order by t.number`,
    [slug]
  );
  expect(rows.map((row) => row.number)).toEqual(
    Array.from({ length: 20 }, (_, i) => i + 1)
  );
});
