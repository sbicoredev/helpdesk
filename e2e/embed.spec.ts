import type { Server } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { createWorkspaceRow, queryDb } from "./helpers/database";
import { createTeammate, createUser, open, signIn } from "./helpers/users";

const settings = "/dashboard/settings/workspace";

/** A company's own website: one page, on its own origin, with the widget. */
async function serveSite(appUrl: string, slug: string) {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>Shop</title><h1>Shop</h1>
      <script src="${appUrl}/widget.js" data-workspace="${slug}" defer></script>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, origin: `http://localhost:${port}` };
}

const closeServer = (server: Server) => {
  server.closeAllConnections();
  server.close();
};

/** Saving localhost is refused in a production build, so it is set here. */
const allowSite = (slug: string, origin: string) =>
  queryDb("update app.organizations set allowed_origins = $2 where slug = $1", [
    slug,
    [origin],
  ]);

const widget = (page: Page) => ({
  button: page.getByRole("button", { name: /^(Contact support|Close)$/u }),
  frame: page.locator('iframe[title="Contact support"]'),
  form: page.frameLocator('iframe[title="Contact support"]'),
});

test("a listed site can take a request through the widget", async ({
  page,
  baseURL,
}) => {
  const { name, slug } = await createWorkspaceRow("widget");
  const site = await serveSite(baseURL as string, slug);
  try {
    await allowSite(slug, site.origin);
    await page.goto(site.origin);
    const { button, frame, form } = widget(page);

    await expect(button).toHaveText("Contact support");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(frame).toHaveCount(0);

    await button.click();
    await expect(button).toHaveText("Close");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(frame).toBeFocused();
    await expect(form.getByText(`Contact ${name}`)).toBeVisible();

    // Escape pressed inside the frame closes it, and what was typed stays.
    await form.getByLabel("Your name").fill("Pat Customer");
    await form.getByLabel("Your name").press("Escape");
    await expect(frame).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await expect(form.getByLabel("Your name")).toHaveValue("Pat Customer");

    // So does Escape pressed on the site's own page.
    await button.press("Escape");
    await expect(frame).toBeHidden();
    await expect(button).toHaveAttribute("aria-expanded", "false");

    await button.click();
    await form.getByLabel("Email address").fill("pat@example.test");
    await form.getByLabel("Subject").fill("Sent from the widget");
    await form.getByLabel("Message").fill("Hello from your website.");
    await form.getByRole("button", { name: "Send request" }).click();
    await expect(form.getByText("Request received")).toBeVisible();

    expect(
      await queryDb(
        `select t.subject from app.tickets t
         join app.organizations o on o.id = t.organization_id
         where o.slug = $1`,
        [slug]
      )
    ).toEqual([{ subject: "Sent from the widget" }]);
  } finally {
    closeServer(site.server);
  }
});

test("the browser blocks the form on a site that is not listed", async ({
  page,
  baseURL,
}) => {
  const { name, slug } = await createWorkspaceRow("unlisted");
  const site = await serveSite(baseURL as string, slug);
  try {
    await allowSite(slug, "https://listed.example.test");
    const blocked = page.waitForEvent("console", (message) =>
      message.text().includes("frame-ancestors")
    );
    await page.goto(site.origin);
    const { button, form } = widget(page);
    await button.click();

    await blocked;
    await expect(form.getByText(`Contact ${name}`)).toHaveCount(0);
  } finally {
    closeServer(site.server);
  }
});

test("only the embedded form of a company may be framed", async ({
  request,
}) => {
  const { slug } = await createWorkspaceRow("framing");
  await allowSite(slug, "https://listed.example.test");

  const embed = await request.get(`/embed/${slug}`);
  expect(embed.headers()["content-security-policy"]).toContain(
    "frame-ancestors https://listed.example.test"
  );
  expect(embed.headers()["x-frame-options"]).toBeUndefined();

  // The case variant has no page, and must not be left without a policy.
  for (const path of [`/EMBED/${slug}`, `/support/${slug}`]) {
    const response = await request.get(path);
    const headers = response.headers();
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'"
    );
  }
});

test("the owner and admins list the sites; agents do not see the list", async ({
  page,
}) => {
  const owner = await createUser("widget-owner");
  const admin = await createTeammate(owner, "admin", "widget-admin");
  const agent = await createTeammate(owner, "agent", "widget-agent");

  await signIn(page, owner);
  await open(page, settings);
  const sites = page.getByRole("textbox", { name: "Allowed sites" });
  const save = page.getByRole("button", { name: "Save sites" });
  await expect(page.getByRole("textbox", { name: "Script tag" })).toHaveValue(
    /^<script src=".+\/widget\.js" data-workspace=".+" defer><\/script>$/u
  );

  await sites.fill("http://localhost:5173");
  await save.click();
  await expect(
    page.getByText('"http://localhost:5173" is not a site address')
  ).toBeVisible();

  await sites.fill("https://Shop.Example.test/\nhttps://example.test:8443");
  await save.click();
  await expect(page.getByText("Allowed sites saved.")).toBeVisible();
  await page.reload();
  await expect(sites).toHaveValue(
    "https://shop.example.test\nhttps://example.test:8443"
  );
  await page.context().clearCookies();

  await signIn(page, admin);
  await open(page, settings);
  await sites.fill("");
  await save.click();
  await expect(page.getByText("Allowed sites saved.")).toBeVisible();
  await page.reload();
  await expect(sites).toHaveValue("");
  await page.context().clearCookies();

  await signIn(page, agent);
  await open(page, settings);
  await expect(page.getByText("Public page")).toBeVisible();
  await expect(sites).toHaveCount(0);
});
