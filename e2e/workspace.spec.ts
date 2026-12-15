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
    await createUser("founder", null),
    PASSWORD,
    "/onboarding"
  );
  await create(page, "First Co");
  await expect(page).toHaveURL("/dashboard");

  const second = await browser.newContext();
  const other = await second.newPage();
  await signIn(
    other,
    await createUser("latecomer", null),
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
    await createUser("nocompany", null),
    PASSWORD,
    "/onboarding"
  );
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/signin/u);
});

test("an owner must delete the workspace before the account", async ({
  page,
}) => {
  const email = await createUser("closing");
  await signIn(page, email);

  await test.step("the account cannot be deleted while the workspace exists", async () => {
    await open(page, "/dashboard/settings/account");
    await page.getByRole("button", { name: /delete account/iu }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[type="password"]').fill(PASSWORD);
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog.getByText("You own a workspace.")).toBeVisible();
    await expect(page).toHaveURL("/dashboard/settings/account");
  });

  await test.step("the workspace page shows the company and its public address", async () => {
    await open(page, "/dashboard/settings/workspace");
    await expect(page.locator("#workspace-name")).toHaveValue("E2E closing");
    await expect(page.locator("#workspace-url")).toHaveValue(
      /\/support\/e2e-[0-9a-f-]+$/u
    );
  });

  await test.step("deleting needs the name typed exactly", async () => {
    await page.getByRole("button", { name: "Delete workspace" }).click();
    const dialog = page.getByRole("dialog");
    const confirm = dialog.getByRole("button", { name: "Delete workspace" });
    await expect(confirm).toBeDisabled();
    await dialog.locator('input[name="confirmName"]').fill("e2e closing");
    await expect(confirm).toBeDisabled();
    await dialog.locator('input[name="confirmName"]').fill("E2E closing");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(page).toHaveURL("/onboarding");
  });

  await test.step("the dashboard needs a new workspace", async () => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL("/onboarding");
  });
});

test("only the owner is offered the delete button", async ({ page }) => {
  await signIn(page, await createUser("staff", "agent"));
  await open(page, "/dashboard/settings/workspace");
  await expect(page.locator("#workspace-name")).toHaveValue("E2E staff");
  await expect(
    page.getByRole("button", { name: "Delete workspace" })
  ).toHaveCount(0);
});
