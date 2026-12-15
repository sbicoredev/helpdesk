import { expect, test } from "@playwright/test";

import { getLatestOtpFor, SUBJECT } from "./helpers/mailpit";
import {
  createUser,
  open,
  PASSWORD,
  signIn,
  uniqueEmail,
} from "./helpers/users";

const slugFor = (tag: string) => `e2e-${tag}-${Date.now().toString(36)}`;

test("sign up, create a company and reach the dashboard", async ({ page }) => {
  const email = uniqueEmail("company");
  const slug = slugFor("acme");

  await test.step("sign up and verify", async () => {
    await open(page, "/signup");
    await page.locator('input[name="name"]').fill("E2E Founder");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL("/verify-email");
    await page.waitForLoadState("networkidle");
    await page
      .locator('[data-slot="input-otp"]')
      .fill(await getLatestOtpFor(email, SUBJECT.signUp));
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL("/onboarding");
  });

  await test.step("the dashboard is out of reach until there is a company", async () => {
    await page.goto("/dashboard/settings/account");
    await expect(page).toHaveURL("/onboarding");
  });

  await test.step("the address follows the name until it is edited", async () => {
    await page.waitForLoadState("networkidle");
    await page.locator('input[name="name"]').fill("Café Müller & Sons");
    await expect(page.locator('input[name="slug"]')).toHaveValue(
      "cafe-muller-sons"
    );
    await page.locator('input[name="slug"]').fill(slug);
    await page.locator('input[name="name"]').fill("Acme Support");
    await expect(page.locator('input[name="slug"]')).toHaveValue(slug);
  });

  await test.step("create the company", async () => {
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page).toHaveURL("/dashboard");
  });

  await test.step("a company owner is not sent back to onboarding", async () => {
    await page.goto("/onboarding");
    await expect(page).toHaveURL("/dashboard");
  });
});

test("an address that is taken is refused with a clear message", async ({
  page,
  browser,
}) => {
  const slug = slugFor("taken");
  const create = async (target: typeof page, name: string) => {
    await target.waitForLoadState("networkidle");
    await target.locator('input[name="name"]').fill(name);
    await target.locator('input[name="slug"]').fill(slug);
    await target.getByRole("button", { name: "Create workspace" }).click();
  };

  await signIn(
    page,
    await createUser("founder", "user", null),
    PASSWORD,
    "/onboarding"
  );
  await create(page, "First Co");
  await expect(page).toHaveURL("/dashboard");

  const second = await browser.newContext();
  const other = await second.newPage();
  await signIn(
    other,
    await createUser("latecomer", "user", null),
    PASSWORD,
    "/onboarding"
  );
  await create(other, "Second Co");
  await expect(
    other.getByText("That address is already taken. Choose another.")
  ).toBeVisible();
  await expect(other).toHaveURL("/onboarding");
  await second.close();
});

test("users without a company can sign out from onboarding", async ({
  page,
}) => {
  await signIn(
    page,
    await createUser("nocompany", "user", null),
    PASSWORD,
    "/onboarding"
  );
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/signin/u);
});
