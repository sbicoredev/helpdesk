import { createHash, randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

import { createTicket, queryDb, workspaceSlugOf } from "./helpers/database";
import { getLatestMessageFor } from "./helpers/mailpit";
import { createUser, open, signIn, uniqueEmail } from "./helpers/users";

config({ quiet: true });

const MB = 1024 * 1024;

/** A file with a real PNG signature, padded to `size` bytes. */
const png = (name: string, size = 64) => ({
  name,
  mimeType: "image/png",
  buffer: Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(size - 8, 7),
  ]),
});
const pdf = (name: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
});

const storage = () =>
  createClient(
    process.env.SUPABASE_URL ?? "",
    process.env.SUPABASE_SECRET_KEY ?? "",
    { auth: { persistSession: false } }
  ).storage.from("ticket-files");

const objectExists = async (path: string) => {
  const { data, error } = await storage().download(path);
  return !error && data !== null;
};

async function sendRequest(page: Page, subject: string) {
  await page.locator('input[name="name"]').fill("Pat Customer");
  await page.locator('input[name="email"]').fill(uniqueEmail("customer"));
  await page.locator('input[name="subject"]').fill(subject);
  await page.locator('textarea[name="message"]').fill("See the attached.");
  await page.getByRole("button", { name: "Send request" }).click();
}

const filesOf = (subject: string) =>
  queryDb<{
    file_name: string;
    object_path: string;
    message_id: string | null;
  }>(
    `select a.file_name, a.object_path, a.message_id
     from app.attachments a join app.tickets t on t.id = a.ticket_id
     where t.subject = $1 order by a.created_at`,
    [subject]
  );

test("files travel in both directions and are only ever downloads", async ({
  page,
  browser,
}) => {
  const agent = await createUser("files");
  const slug = await workspaceSlugOf(agent);
  const subject = `Files ${randomUUID().slice(0, 8)}`;

  const customer = await browser.newContext();
  const customerPage = await customer.newPage();

  await test.step("a new request carries its files", async () => {
    await open(customerPage, `/support/${slug}`);
    await customerPage
      .locator('input[type="file"]')
      .setInputFiles([png("photo.png"), pdf("invoice.pdf")]);
    await expect(customerPage.getByText("Sent with your message")).toHaveCount(
      2
    );
    await sendRequest(customerPage, subject);
    await expect(customerPage.getByText("Request received")).toBeVisible();
    await expect(customerPage.getByText(/did not arrive/iu)).toHaveCount(0);
    const stored = await filesOf(subject);
    expect(stored.map((file) => file.file_name).sort()).toEqual([
      "invoice.pdf",
      "photo.png",
    ]);
    expect(stored.every((file) => file.message_id !== null)).toBe(true);
    // The name the customer chose is never part of the path.
    expect(stored.some((file) => file.object_path.includes("photo"))).toBe(
      false
    );
  });

  await test.step("the agent downloads one, as an attachment that cannot run", async () => {
    await signIn(page, agent);
    await open(page, "/dashboard/tickets");
    await page.getByRole("link", { name: subject }).click();
    const link = page.getByRole("link", { name: /photo\.png/u });
    await expect(link).toBeVisible();
    const response = await page.request.get(
      (await link.getAttribute("href")) as string
    );
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain("attachment");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["content-security-policy"]).toContain("sandbox");
    expect(Buffer.compare(await response.body(), png("photo.png").buffer)).toBe(
      0
    );
  });

  await test.step("the agent answers with a file, which the customer opens from their link", async () => {
    await page.locator('input[type="file"]').setInputFiles(pdf("answer.pdf"));
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    await page.locator('textarea[name="body"]').fill("Here is the answer.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.getByRole("list", { name: "Conversation" })
    ).toContainText("answer.pdf");

    const [requester] = await queryDb<{ email: string }>(
      "select requester_email as email from app.tickets where subject = $1",
      [subject]
    );
    const email = requester?.email ?? "";
    const mail = await getLatestMessageFor(email, "received your request");
    const ticketPath = new URL(
      mail.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0] as string
    ).pathname;
    await customerPage.goto(ticketPath);
    const link = customerPage.getByRole("link", { name: /answer\.pdf/u });
    await expect(link).toBeVisible();
    const href = (await link.getAttribute("href")) as string;
    expect(href).toContain("?token=");
    const response = await customerPage.request.get(href);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain("attachment");

    // The same address without the token, or with a wrong one, is nothing.
    const bare = href.split("?")[0] as string;
    expect((await customerPage.request.get(bare)).status()).toBe(404);
    expect(
      (
        await customerPage.request.get(`${bare}?token=${"x".repeat(43)}`)
      ).status()
    ).toBe(404);
  });

  await test.step("the customer replies with a file and the agent sees it", async () => {
    await customerPage
      .locator('input[type="file"]')
      .setInputFiles(png("after.png"));
    await expect(
      customerPage.getByText("Ready", { exact: true })
    ).toBeVisible();
    await customerPage.locator('textarea[name="body"]').fill("And one more.");
    await customerPage.getByRole("button", { name: "Send reply" }).click();
    await expect(customerPage.getByText("after.png")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("link", { name: /after\.png/u })).toBeVisible();
  });
});

test("a 4 MB file goes through, and what is not a picture or a PDF is refused", async ({
  browser,
}) => {
  const agent = await createUser("limits");
  const slug = await workspaceSlugOf(agent);
  const subject = `Limits ${randomUUID().slice(0, 8)}`;
  const page = await (await browser.newContext()).newPage();
  await open(page, `/support/${slug}`);

  await test.step("an HTML file renamed to .png is refused in the form", async () => {
    // The form only checks size and count; the server checks the bytes.
    await page.locator('input[type="file"]').setInputFiles({
      name: "page.png",
      mimeType: "image/png",
      buffer: Buffer.from("<html><script>alert(1)</script></html>"),
    });
    await sendRequest(page, subject);
    await expect(page.getByText("Request received")).toBeVisible();
    await expect(page.getByText(/did not arrive/iu)).toBeVisible();
    expect(await filesOf(subject)).toEqual([]);
  });

  await test.step("a file of exactly 4 MB is stored", async () => {
    const second = `${subject} again`;
    await open(page, `/support/${slug}`);
    await page
      .locator('input[type="file"]')
      .setInputFiles(png("big.png", 4 * MB));
    await sendRequest(page, second);
    await expect(page.getByText("Request received")).toBeVisible();
    await expect(page.getByText(/did not arrive/iu)).toHaveCount(0);
    const [stored] = await filesOf(second);
    expect(stored?.file_name).toBe("big.png");
    const { data } = await storage().download(stored?.object_path ?? "");
    expect(data?.size).toBe(4 * MB);
  });

  await test.step("one byte over is refused before it is sent", async () => {
    await open(page, `/support/${slug}`);
    await page
      .locator('input[type="file"]')
      .setInputFiles(png("over.png", 4 * MB + 1));
    await expect(
      page.getByText(/4 MB|too large|larger/iu).first()
    ).toBeVisible();
  });
});

test("another company and an unrelated link reach nothing", async ({
  page,
  browser,
}) => {
  const owner = await createUser("owner-a");
  const stranger = await createUser("owner-b");
  const slug = await workspaceSlugOf(owner);
  const other = await workspaceSlugOf(stranger);
  const ticketId = await createTicket(slug, { subject: "Mine" });
  const otherTicket = await createTicket(other, { subject: "Theirs" });
  const [created] = await queryDb<{ id: string }>(
    `insert into app.attachments (organization_id, ticket_id, message_id, file_name, mime_type, size_bytes)
     select t.organization_id, t.id, (select m.id from app.messages m where m.ticket_id = t.id limit 1), 'secret.png', 'image/png', 8
     from app.tickets t where t.id = $1 returning id`,
    [ticketId]
  );
  const id = created?.id ?? "";

  await signIn(page, stranger);
  expect((await page.request.get(`/api/attachments/${id}`)).status()).toBe(404);

  // A view link of another ticket does not reach this file either.
  const token = randomUUID().replaceAll("-", "").padEnd(43, "a");
  const hash = createHash("sha256").update(token).digest("hex");
  await queryDb(
    "insert into app.ticket_links (ticket_id, token_hash) values ($1, decode($2, 'hex'))",
    [otherTicket, hash]
  );
  const visitor = await browser.newContext();
  expect(
    (
      await visitor.request.get(`/api/attachments/${id}?token=${token}`)
    ).status()
  ).toBe(404);
});

test("the job removes uploads nobody sent, and deleting a workspace removes the files", async ({
  page,
  request,
}) => {
  const owner = await createUser("cleanup");
  const slug = await workspaceSlugOf(owner);
  const ticketId = await createTicket(slug, { subject: "Cleanup" });
  await test.step("an unsent upload is removed a day later, object and row", async () => {
    await signIn(page, owner);
    await open(page, `/dashboard/tickets/${ticketId}`);
    await page.locator('input[type="file"]').setInputFiles(png("unsent.png"));
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    const [row] = await filesOf("Cleanup");
    expect(row?.message_id).toBeNull();
    expect(await objectExists(row?.object_path ?? "")).toBe(true);

    const secret = process.env.JOB_SECRET;
    const run = () =>
      request.post("/api/jobs/scheduled", {
        headers: { authorization: `Bearer ${secret}` },
      });
    // A fresh upload is left alone.
    expect((await (await run()).json()).uploads.removed).toBeGreaterThanOrEqual(
      0
    );
    expect(await objectExists(row?.object_path ?? "")).toBe(true);

    await queryDb(
      "update app.attachments set created_at = now() - interval '25 hours' where object_path = $1",
      [row?.object_path]
    );
    expect((await (await run()).json()).uploads.removed).toBeGreaterThanOrEqual(
      1
    );
    expect(await filesOf("Cleanup")).toEqual([]);
    expect(await objectExists(row?.object_path ?? "")).toBe(false);
  });

  await test.step("deleting the workspace removes a sent file and a pending one", async () => {
    await open(page, `/dashboard/tickets/${ticketId}`);
    await page.locator('input[type="file"]').setInputFiles([png("sent.png")]);
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    await page.locator('textarea[name="body"]').fill("With a file.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(
      page.getByRole("list", { name: "Conversation" })
    ).toContainText("sent.png");
    await page
      .locator('input[type="file"]')
      .setInputFiles([png("pending.png")]);
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    const files = await filesOf("Cleanup");
    expect(files.map((file) => file.file_name).sort()).toEqual([
      "pending.png",
      "sent.png",
    ]);
    for (const file of files) {
      expect(await objectExists(file.object_path)).toBe(true);
    }

    await open(page, "/dashboard/settings/workspace");
    await page.getByRole("button", { name: "Delete workspace" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[name="confirmName"]').fill("E2E cleanup");
    await dialog.getByRole("button", { name: "Delete workspace" }).click();
    await expect(page).toHaveURL("/onboarding");

    for (const file of files) {
      expect(await objectExists(file.object_path)).toBe(false);
    }
  });
});
