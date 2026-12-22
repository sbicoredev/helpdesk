import { expect, test } from "@playwright/test";

import { createWorkspaceRow } from "./helpers/database";
import { open } from "./helpers/users";

test("every public page has one main heading inside a main landmark", async ({
  page,
}) => {
  const { slug } = await createWorkspaceRow("headings");
  for (const path of [
    "/",
    "/signin",
    "/signup",
    "/forgot-password",
    `/support/${slug}`,
    `/support/${slug}-missing`,
    "/no-such-page",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  }
});

test("the request form explains a refusal and a lost connection", async ({
  page,
}) => {
  const { slug } = await createWorkspaceRow("errors");
  await open(page, `/support/${slug}`);
  // Spaces satisfy the browser's own "required" check, not the app's.
  await page.getByLabel("Your name").fill("   ");
  await page.getByLabel("Email address").fill("pat@example.test");
  await page.getByLabel("Subject").fill("Hello");
  await page.getByLabel("Message").fill("Hello");
  const send = page.getByRole("button", { name: "Send request" });

  await send.click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(page.getByText("[object Object]")).toHaveCount(0);

  await page.getByLabel("Your name").fill("Pat Customer");
  await page.route(`**/support/${slug}`, (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue()
  );
  await send.click();
  await expect(
    page.getByText("Something went wrong. Please try again.")
  ).toBeVisible();
  await expect(page.getByLabel("Subject")).toHaveValue("Hello");
});
