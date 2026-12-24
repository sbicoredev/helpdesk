import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
  addStaffMessage,
  createTicket,
  createWorkspaceRow,
  queryDb,
  workspaceSlugOf,
} from "./helpers/database";
import { getLatestMessageFor } from "./helpers/mailpit";
import {
  createTeammate,
  createUser,
  open,
  signIn,
  uniqueEmail,
} from "./helpers/users";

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

test("the emailed link opens the thread without the company's private notes", async ({
  page,
}) => {
  const { name, slug } = await createWorkspaceRow("link");
  const email = uniqueEmail("customer");

  await open(page, `/support/${slug}`);
  await sendRequest(page, {
    name: "Pat Customer",
    email,
    subject: "Invoice total",
    message: "The total is wrong.",
  });
  await expect(page.getByText("Request received")).toBeVisible();

  const mail = await getLatestMessageFor(
    email,
    `${name} received your request`
  );
  expect(mail.Text).toContain("Your ticket number is #1");
  const link = mail.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0];
  expect(link).toBeTruthy();

  await queryDb(
    `insert into app.messages (ticket_id, organization_id, author_type, author_name, body, is_internal)
     select t.id, t.organization_id, 'agent', 'Alice', $2, $3
     from app.tickets t join app.organizations o on o.id = t.organization_id
     where o.slug = $1`,
    [slug, "Private: check the warranty", true]
  );
  await queryDb(
    `insert into app.messages (ticket_id, organization_id, author_type, author_name, body)
     select t.id, t.organization_id, 'agent', 'Alice', $2
     from app.tickets t join app.organizations o on o.id = t.organization_id
     where o.slug = $1`,
    [slug, "We are looking at it."]
  );

  const path = new URL(link as string).pathname;
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["cache-control"]).toBe("no-store");
  expect(response?.headers()["x-robots-tag"]).toContain("noindex");

  await expect(page.getByText("#1 Invoice total")).toBeVisible();
  await expect(page.getByText("The total is wrong.")).toBeVisible();
  await expect(page.getByText("We are looking at it.")).toBeVisible();
  await expect(page.getByText("Private: check the warranty")).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Send reply" })).toBeVisible();
});

/** Files a request through the public form and returns the path of its mailed link. */
async function requestThroughForm(
  page: Page,
  slug: string,
  subject: string,
  email = uniqueEmail("customer")
) {
  await open(page, `/support/${slug}`);
  await sendRequest(page, {
    name: "Pat Customer",
    email,
    subject,
    message: "It is smoking.",
  });
  await expect(page.getByText("Request received")).toBeVisible();
  const mail = await getLatestMessageFor(email, "received your request");
  return new URL(mail.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0] as string)
    .pathname;
}

test("a customer replies from their link and the assigned agent is told", async ({
  page,
  browser,
}) => {
  const agent = await createUser("answered");
  const slug = await workspaceSlugOf(agent);

  const customer = await browser.newContext();
  const customerPage = await customer.newPage();
  const link = await requestThroughForm(customerPage, slug, "Printer on fire");

  const [ticket] = await queryDb<{ id: string }>(
    `select t.id from app.tickets t
     join app.organizations o on o.id = t.organization_id where o.slug = $1`,
    [slug]
  );
  const ticketId = ticket?.id as string;
  await queryDb(
    `update app.tickets
     set assignee_id = (select id from app.profiles where email = $2), status = 'pending'
     where id = $1`,
    [ticketId, agent]
  );

  await open(customerPage, link);
  await customerPage
    .locator('textarea[name="body"]')
    .fill("It is still smoking.");
  await customerPage.getByRole("button", { name: "Send reply" }).click();
  await expect(customerPage.getByText("Reply sent.")).toBeVisible();
  await expect(
    customerPage
      .getByRole("listitem")
      .filter({ hasText: "It is still smoking." })
  ).toContainText("Pat Customer");
  await expect(customerPage.locator('textarea[name="body"]')).toHaveValue("");

  const [message] = await queryDb<{
    author_type: string;
    author_name: string;
    author_id: string | null;
    is_internal: boolean;
    status: string;
  }>(
    `select m.author_type, m.author_name, m.author_id, m.is_internal, t.status
     from app.messages m join app.tickets t on t.id = m.ticket_id
     where m.ticket_id = $1 and m.body = $2`,
    [ticketId, "It is still smoking."]
  );
  expect(message).toEqual({
    author_type: "customer",
    author_name: "Pat Customer",
    author_id: null,
    is_internal: false,
    status: "open",
  });

  await signIn(page, agent);
  await open(page, "/dashboard/notifications");
  await expect(page.getByText("New reply on #1")).toBeVisible();
  await open(page, `/dashboard/tickets/${ticketId}`);
  await expect(page.getByRole("list", { name: "Conversation" })).toContainText(
    "It is still smoking."
  );
  await customer.close();
});

test("a reply on a resolved ticket says so and reopens it", async ({
  page,
}) => {
  const { slug } = await createWorkspaceRow("reopen");
  const link = await requestThroughForm(page, slug, "Wrong total");
  await queryDb(
    `update app.tickets set status = 'resolved'
     where organization_id = (select id from app.organizations where slug = $1)`,
    [slug]
  );

  await open(page, link);
  await expect(page.getByText("Replying reopens it.")).toBeVisible();
  await page.locator('textarea[name="body"]').fill("It came back.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();

  const [row] = await queryDb<{ status: string }>(
    `select status from app.tickets
     where organization_id = (select id from app.organizations where slug = $1)`,
    [slug]
  );
  expect(row?.status).toBe("open");
});

test("a reply sent after the link was revoked is refused and stores nothing", async ({
  page,
}) => {
  const { slug } = await createWorkspaceRow("revoked");
  const link = await requestThroughForm(page, slug, "Late answer");

  await open(page, link);
  await queryDb(
    `update app.ticket_links set revoked_at = now()
     where ticket_id in (select t.id from app.tickets t
       join app.organizations o on o.id = t.organization_id where o.slug = $1)`,
    [slug]
  );
  await page.locator('textarea[name="body"]').fill("Anyone there?");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(
    page.getByText("This link has expired or was taken back")
  ).toBeVisible();

  const [count] = await queryDb<{ n: string }>(
    "select count(*) as n from app.messages where body = $1",
    ["Anyone there?"]
  );
  expect(count?.n).toBe("0");
});

test("an unknown link is a 404 and one that has run out offers a new link", async ({
  page,
}) => {
  const unknown = await page.goto(`/ticket/${"A".repeat(43)}`);
  expect(unknown?.status()).toBe(404);
  const malformed = await page.goto("/ticket/not-a-token");
  expect(malformed?.status()).toBe(404);

  const { slug } = await createWorkspaceRow("expired");
  const email = uniqueEmail("customer");
  await open(page, `/support/${slug}`);
  await sendRequest(page, {
    name: "Pat Customer",
    email,
    subject: "Late",
    message: "Hello.",
  });
  await expect(page.getByText("Request received")).toBeVisible();
  const mail = await getLatestMessageFor(email, "received your request");
  const path = new URL(
    mail.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0] as string
  ).pathname;

  await queryDb(
    `update app.ticket_links set expires_at = now() - interval '1 minute'
     where ticket_id in (select t.id from app.tickets t
       join app.organizations o on o.id = t.organization_id where o.slug = $1)`,
    [slug]
  );
  const expired = await page.goto(path);
  expect(expired?.status()).toBe(200);
  await expect(page.getByText("This link no longer works")).toBeVisible();
  await expect(page.getByText("Late", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});

test("an agent revokes the customer's links and the customer gets a new one by mail", async ({
  page,
  browser,
}) => {
  const agent = await createUser("revoker");
  const slug = await workspaceSlugOf(agent);
  const customerEmail = uniqueEmail("customer");

  const customer = await browser.newContext();
  const customerPage = await customer.newPage();
  const link = await requestThroughForm(
    customerPage,
    slug,
    "Printer on fire",
    customerEmail
  );
  await open(customerPage, link);
  await expect(customerPage.getByText("#1 Printer on fire")).toBeVisible();

  await signIn(page, agent);
  await open(page, "/dashboard/tickets");
  await page.getByRole("link", { name: "Printer on fire" }).click();
  await page.getByRole("button", { name: "Revoke customer links" }).click();
  await page.getByRole("button", { name: "Revoke links", exact: true }).click();
  await expect(page.getByText("Customer links revoked.")).toBeVisible();

  await open(customerPage, link);
  await expect(
    customerPage.getByText("This link no longer works")
  ).toBeVisible();
  await expect(customerPage.getByText("Printer on fire")).toHaveCount(0);
  await customerPage
    .getByRole("button", { name: "Email me a new link" })
    .click();
  await expect(
    customerPage.getByText("If this request exists, a new link was sent")
  ).toBeVisible();

  const renewal = await getLatestMessageFor(customerEmail, "Your new link");
  const newLink = new URL(
    renewal.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0] as string
  ).pathname;
  expect(newLink).not.toBe(link);

  await open(customerPage, newLink);
  await expect(customerPage.getByText("#1 Printer on fire")).toBeVisible();
  await open(customerPage, link);
  await expect(
    customerPage.getByText("This link no longer works")
  ).toBeVisible();
  await customer.close();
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

test("a request sent from the public page shows up in the agent's list", async ({
  page,
  browser,
}) => {
  const agent = await createUser("lister");
  const slug = await workspaceSlugOf(agent);
  const other = await createWorkspaceRow("other");
  await queryDb("select private.submit_ticket($1, $2, $3, $4, $5)", [
    other.slug,
    "Someone Else",
    uniqueEmail("elsewhere"),
    "Belongs to another company",
    "Hello.",
  ]);

  await signIn(page, agent);
  await open(page, "/dashboard/tickets");
  await expect(page.getByText("No tickets yet")).toBeVisible();

  const customer = await browser.newContext();
  const customerPage = await customer.newPage();
  await open(customerPage, `/support/${slug}`);
  await sendRequest(customerPage, {
    name: "Pat Customer",
    email: uniqueEmail("customer"),
    subject: "Printer on fire",
    message: "It is smoking.",
  });
  await expect(customerPage.getByText("Request received")).toBeVisible();
  await customer.close();

  await open(page, "/dashboard/tickets");
  const row = page.getByRole("row", { name: /Printer on fire/u });
  await expect(row).toContainText("#1");
  await expect(row).toContainText("Pat Customer");
  await expect(row).toContainText("Open");
  await expect(page.getByText("Belongs to another company")).toHaveCount(0);
});

test("the list is paged, newest activity first", async ({ page }) => {
  const agent = await createUser("pager");
  const slug = await workspaceSlugOf(agent);
  await queryDb(
    `insert into app.tickets (organization_id, number, subject, requester_name, requester_email, updated_at)
     select o.id, i, 'Ticket ' || i, 'Pat', 'pat' || i || '@example.test', now() - make_interval(mins => 100 - i)
     from app.organizations o, generate_series(1, 30) i where o.slug = $1`,
    [slug]
  );

  await signIn(page, agent);
  await open(page, "/dashboard/tickets");
  await expect(page.getByRole("row", { name: /Ticket 30/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ticket 6\b/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ticket 5\b/u })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Newer" })).toHaveCount(0);

  await page.getByRole("link", { name: "Older" }).click();
  await expect(page).toHaveURL(/page=2/u);
  await expect(page.getByRole("row", { name: /Ticket 5\b/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ticket 1\b/u })).toBeVisible();
  await expect(page.getByRole("link", { name: "Older" })).toHaveCount(0);

  await page.getByRole("link", { name: "Newer" }).click();
  await expect(page.getByRole("row", { name: /Ticket 30/u })).toBeVisible();

  await open(page, "/dashboard/tickets?page=nonsense");
  await expect(page.getByRole("row", { name: /Ticket 30/u })).toBeVisible();
});

test("an agent opens a ticket from the list and reads the whole conversation", async ({
  page,
}) => {
  const agent = await createUser("reader");
  const slug = await workspaceSlugOf(agent);
  const ticketId = await createTicket(slug, {
    subject: "Printer on fire",
    message: "It is smoking.",
  });
  await addStaffMessage(ticketId, { authorName: "Alice", body: "Unplug it." });
  await addStaffMessage(ticketId, {
    authorName: "Alice",
    body: "Private: check the warranty",
    isInternal: true,
  });

  await signIn(page, agent);
  await open(page, "/dashboard/tickets");
  await page.getByRole("link", { name: "Printer on fire" }).click();
  await expect(page).toHaveURL(`/dashboard/tickets/${ticketId}`);

  await expect(page.getByText("#1 Printer on fire")).toBeVisible();
  const messages = page.getByRole("list", { name: "Conversation" });
  await expect(messages.getByRole("listitem")).toHaveCount(3);
  await expect(messages.getByRole("listitem").nth(0)).toContainText(
    "It is smoking."
  );
  await expect(messages.getByRole("listitem").nth(1)).toContainText(
    "Unplug it."
  );

  const note = messages.getByRole("listitem").filter({
    hasText: "Private: check the warranty",
  });
  await expect(note).toContainText("Private note");
  await expect(note).toContainText("Only your team can see this");
  await expect(
    messages.getByRole("listitem").filter({ hasText: "Unplug it." })
  ).not.toContainText("Private note");
});

test("another company's ticket and an id that is not one show the 404 page", async ({
  page,
}) => {
  const agent = await createUser("snoop");
  const other = await createWorkspaceRow("elsewhere");
  const foreignId = await createTicket(other.slug, {
    subject: "Belongs to another company",
  });

  await signIn(page, agent);
  for (const id of [foreignId, randomUUID(), "not-an-id"]) {
    await open(page, `/dashboard/tickets/${id}`);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page.getByText("Belongs to another company")).toHaveCount(0);
  }
});

test("an agent replies, picks the status, and the customer sees the reply but not a private note", async ({
  page,
  browser,
}) => {
  const agent = await createUser("replier");
  const slug = await workspaceSlugOf(agent);
  // Unique, so the lookup below finds one message however often this runs.
  const reply = `Please unplug it. ${randomUUID().slice(0, 8)}`;
  const customerEmail = uniqueEmail("customer");

  const customer = await browser.newContext();
  const customerPage = await customer.newPage();
  await open(customerPage, `/support/${slug}`);
  await sendRequest(customerPage, {
    name: "Pat Customer",
    email: customerEmail,
    subject: "Printer on fire",
    message: "It is smoking.",
  });
  await expect(customerPage.getByText("Request received")).toBeVisible();
  const mail = await getLatestMessageFor(
    customerEmail,
    "received your request"
  );
  const link = new URL(
    mail.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0] as string
  ).pathname;

  await signIn(page, agent);
  await open(page, "/dashboard/tickets");
  await page.getByRole("link", { name: "Printer on fire" }).click();

  await page.locator('textarea[name="body"]').fill(reply);
  await page.getByRole("button", { name: "Send reply" }).click();
  const conversation = page.getByRole("list", { name: "Conversation" });
  await expect(conversation).toContainText(reply);
  await expect(page.locator('textarea[name="body"]')).toHaveValue("");

  await page.getByRole("button", { name: "Private note", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add private note" })
  ).toBeVisible();
  await page
    .locator('textarea[name="body"]')
    .fill("Private: check the warranty");
  await page.getByRole("button", { name: "Add private note" }).click();
  const note = conversation.getByRole("listitem").filter({
    hasText: "Private: check the warranty",
  });
  await expect(note).toContainText("Private note");
  // The composer goes back to a reply after a note.
  await expect(page.getByRole("button", { name: "Send reply" })).toBeVisible();

  const [row] = await queryDb<{
    status: string;
    author_name: string;
    is_internal: boolean;
  }>(
    `select t.status, m.author_name, m.is_internal
     from app.tickets t join app.messages m on m.ticket_id = t.id
     where t.id = (select ticket_id from app.messages where body = $1)
       and m.body = $1`,
    [reply]
  );
  expect(row).toEqual({
    status: "pending",
    author_name: "E2E replier",
    is_internal: false,
  });

  await open(customerPage, link);
  await expect(customerPage.getByText(reply)).toBeVisible();
  await expect(
    customerPage.getByText("Private: check the warranty")
  ).toHaveCount(0);

  // The reply also arrives by mail, with a link of its own; the note does not.
  const replyMail = await getLatestMessageFor(
    customerEmail,
    "replied to your request"
  );
  // The mail says there is a reply; the text stays on the ticket page.
  expect(replyMail.Text).not.toContain(reply);
  expect(replyMail.Text).not.toContain("Private: check the warranty");
  const replyLink = replyMail.Text.match(/https?:\/\/\S+\/ticket\/\S+/u)?.[0];
  expect(replyLink).toBeTruthy();
  expect(replyLink).not.toBe(`${new URL(replyLink as string).origin}${link}`);
  await customer.close();
});

test("a reply can leave the ticket resolved", async ({ page }) => {
  const agent = await createUser("resolver");
  const slug = await workspaceSlugOf(agent);
  const ticketId = await createTicket(slug, { subject: "Wrong total" });

  await signIn(page, agent);
  await open(page, `/dashboard/tickets/${ticketId}`);
  await page.locator('textarea[name="body"]').fill("Fixed, sorry about that.");
  await page.locator("#status").click();
  await page.getByRole("option", { name: "Resolved" }).click();
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByRole("list", { name: "Conversation" })).toContainText(
    "Fixed, sorry about that."
  );

  const [row] = await queryDb<{ status: string }>(
    "select status from app.tickets where id = $1",
    [ticketId]
  );
  expect(row?.status).toBe("resolved");
});

test("an agent assigns a ticket, changes its status and priority, and takes it off again", async ({
  page,
}) => {
  const owner = await createUser("assigner");
  const slug = await workspaceSlugOf(owner);
  await createTeammate(owner, "agent", "colleague");
  const ticketId = await createTicket(slug, { subject: "Broken scanner" });

  await signIn(page, owner);
  await open(page, "/dashboard/tickets");
  const listRow = page.getByRole("row", { name: /Broken scanner/u });
  await expect(listRow).toContainText("Unassigned");

  await listRow.getByRole("link", { name: "Broken scanner" }).click();
  await expect(page.locator("#ticket-assignee")).toContainText("Unassigned");

  await page.locator("#ticket-assignee").click();
  await expect(
    page.getByRole("option", { name: "E2E assigner (you)" })
  ).toBeVisible();
  await page.getByRole("option", { name: "E2E colleague" }).click();
  await expect(page.getByText("Ticket assigned.")).toBeVisible();

  await page.locator("#ticket-status").click();
  await page.getByRole("option", { name: "Resolved" }).click();
  await expect(page.getByText("Status updated.")).toBeVisible();

  await page.locator("#ticket-priority").click();
  await page.getByRole("option", { name: "Urgent" }).click();
  await expect(page.getByText("Priority updated.")).toBeVisible();

  const read = () =>
    queryDb<{ status: string; priority: string; assignee: string | null }>(
      `select t.status, t.priority, p.name as assignee
       from app.tickets t left join app.profiles p on p.id = t.assignee_id
       where t.id = $1`,
      [ticketId]
    );
  expect(await read()).toEqual([
    { status: "resolved", priority: "urgent", assignee: "E2E colleague" },
  ]);

  await open(page, "/dashboard/tickets");
  await expect(
    page.getByRole("row", { name: /Broken scanner/u })
  ).toContainText("E2E colleague");

  await open(page, `/dashboard/tickets/${ticketId}`);
  await expect(page.locator("#ticket-assignee")).toContainText("E2E colleague");
  await page.locator("#ticket-assignee").click();
  await page.getByRole("option", { name: "Unassigned" }).click();
  await expect(page.getByText("Ticket unassigned.")).toBeVisible();
  expect(await read()).toEqual([
    { status: "resolved", priority: "urgent", assignee: null },
  ]);
});

test("removing a colleague takes their tickets off them", async ({ page }) => {
  const owner = await createUser("remover");
  const slug = await workspaceSlugOf(owner);
  const colleague = await createTeammate(owner, "agent", "leaver");
  const ticketId = await createTicket(slug, { subject: "Stuck login" });
  await queryDb(
    `update app.tickets set assignee_id = (select id from app.profiles where email = $2)
     where id = $1`,
    [ticketId, colleague]
  );

  await signIn(page, owner);
  await open(page, "/dashboard/team");
  await page.getByRole("button", { name: "Actions for E2E leaver" }).click();
  await page.getByRole("menuitem", { name: "Remove from workspace" }).click();
  await page.getByRole("button", { name: "Remove member" }).click();
  await expect(page.getByText("E2E leaver was removed.")).toBeVisible();

  const [row] = await queryDb<{ assignee_id: string | null }>(
    "select assignee_id from app.tickets where id = $1",
    [ticketId]
  );
  expect(row?.assignee_id).toBeNull();
});

test("the list filters by status and assignee, and the dashboard counts match", async ({
  page,
}) => {
  const owner = await createUser("filterer");
  const slug = await workspaceSlugOf(owner);
  const colleague = await createTeammate(owner, "agent", "other-agent");
  const other = await createWorkspaceRow("filter-other");
  await createTicket(other.slug, { subject: "Belongs to another company" });

  const subjects = [
    "Mine and open",
    "Theirs and open",
    "Free and open",
    "Free and pending",
    "Free and resolved",
    "Mine and pending",
  ];
  const ids: Record<string, string> = {};
  for (const subject of subjects) {
    ids[subject] = await createTicket(slug, { subject });
  }
  const assign = (subject: string, email: string) =>
    queryDb(
      `update app.tickets set assignee_id = (select id from app.profiles where email = $2)
       where id = $1`,
      [ids[subject], email]
    );
  const setStatus = (subject: string, status: string) =>
    queryDb("update app.tickets set status = $2 where id = $1", [
      ids[subject],
      status,
    ]);
  await assign("Mine and open", owner);
  await assign("Mine and pending", owner);
  await assign("Theirs and open", colleague);
  await setStatus("Free and pending", "pending");
  await setStatus("Mine and pending", "pending");
  await setStatus("Free and resolved", "resolved");

  const showing = async (...shown: string[]) => {
    for (const subject of subjects) {
      await expect(
        page.getByRole("link", { name: subject, exact: true })
      ).toHaveCount(shown.includes(subject) ? 1 : 0);
    }
    await expect(page.getByText("Belongs to another company")).toHaveCount(0);
  };
  const filters = page.getByRole("navigation", { name: "Filter tickets" });

  await signIn(page, owner);

  await open(page, "/dashboard");
  const queue = page.getByRole("list", { name: "Ticket queue" });
  await expect(queue.getByRole("link", { name: /^Open/u })).toHaveText(
    /Open\s*3/u
  );
  await expect(
    queue.getByRole("link", { name: /^Waiting for reply/u })
  ).toHaveText(/Waiting for reply\s*2/u);
  // A resolved ticket nobody has is done, so it is not waiting to be taken.
  await expect(queue.getByRole("link", { name: /^Unassigned/u })).toHaveText(
    /Unassigned\s*2/u
  );

  await queue.getByRole("link", { name: /^Open/u }).click();
  await expect(page).toHaveURL("/dashboard/tickets?status=open");
  await expect(
    filters.getByRole("link", { name: "Open", exact: true })
  ).toHaveAttribute("aria-current", "true");
  await showing("Mine and open", "Theirs and open", "Free and open");

  await filters.getByRole("link", { name: "Mine", exact: true }).click();
  await expect(page).toHaveURL("/dashboard/tickets?status=open&assignee=me");
  await showing("Mine and open");

  await filters.getByRole("link", { name: "Unassigned", exact: true }).click();
  await expect(page).toHaveURL(
    "/dashboard/tickets?status=open&assignee=unassigned"
  );
  await showing("Free and open");

  await filters.getByRole("link", { name: "Resolved", exact: true }).click();
  await expect(page.getByText("No ticket matches these filters")).toBeVisible();
  await showing();

  await filters.getByRole("link", { name: "Any status", exact: true }).click();
  await expect(page).toHaveURL("/dashboard/tickets?assignee=unassigned");
  await showing("Free and open", "Free and pending");

  await filters.getByRole("link", { name: "Resolved", exact: true }).click();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL("/dashboard/tickets");
  await showing(...subjects);

  await open(page, "/dashboard");
  await queue.getByRole("link", { name: /^Unassigned/u }).click();
  await expect(page).toHaveURL("/dashboard/tickets?assignee=unassigned");
  await showing("Free and open", "Free and pending");

  await open(page, "/dashboard/tickets?status=bogus&assignee=everyone");
  await showing(...subjects);
});

test("paging keeps the filters", async ({ page }) => {
  const agent = await createUser("filter-pager");
  const slug = await workspaceSlugOf(agent);
  await queryDb(
    `insert into app.tickets (organization_id, number, subject, requester_name, requester_email, status, updated_at)
     select o.id, i, 'Ticket ' || i, 'Pat', 'pat' || i || '@example.test',
            case when i <= 28 then 'pending' else 'open' end,
            now() - make_interval(mins => 100 - i)
     from app.organizations o, generate_series(1, 30) i where o.slug = $1`,
    [slug]
  );

  await signIn(page, agent);
  await open(page, "/dashboard/tickets?status=pending");
  await expect(page.getByRole("row", { name: /Ticket 28\b/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ticket 29\b/u })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Older" })).toHaveAttribute(
    "href",
    "/dashboard/tickets?status=pending&page=2"
  );

  await page.getByRole("link", { name: "Older" }).click();
  await expect(page).toHaveURL("/dashboard/tickets?status=pending&page=2");
  await expect(page.getByRole("row", { name: /Ticket 3\b/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ticket 1\b/u })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ticket 30\b/u })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Newer" })).toHaveAttribute(
    "href",
    "/dashboard/tickets?status=pending"
  );
});

test("the list searches words, private notes, numbers and addresses in the company only", async ({
  page,
}) => {
  const owner = await createUser("searcher");
  const slug = await workspaceSlugOf(owner);
  const other = await createWorkspaceRow("search-other");
  await createTicket(other.slug, {
    subject: "Zebra from another company",
    message: "Teapot, teapot, teapot.",
  });

  const subjects = ["Broken lamp", "Login page error", "Shipping delay"];
  const lamp = await createTicket(slug, {
    subject: "Broken lamp",
    message: "It flickers.",
  });
  await createTicket(slug, {
    subject: "Login page error",
    message: "The checkout button shows a teapot.",
  });
  const parcel = await createTicket(slug, { subject: "Shipping delay" });
  await addStaffMessage(parcel, {
    authorName: "Agent",
    body: "The courier lost it, ask Hermes.",
    isInternal: true,
  });
  const [lampRow] = await queryDb<{ requester_email: string }>(
    "select requester_email from app.tickets where id = $1",
    [lamp]
  );
  const lampEmail = lampRow?.requester_email ?? "";

  const showing = async (...shown: string[]) => {
    for (const subject of subjects) {
      await expect(
        page.getByRole("link", { name: subject, exact: true })
      ).toHaveCount(shown.includes(subject) ? 1 : 0);
    }
    await expect(page.getByText("Zebra from another company")).toHaveCount(0);
  };
  const search = page.locator("search");
  const searchFor = async (text: string) => {
    await search.getByRole("searchbox", { name: "Search tickets" }).fill(text);
    await search.getByRole("button", { name: "Search", exact: true }).click();
  };

  await signIn(page, owner);
  await open(page, "/dashboard/tickets");
  await showing(...subjects);

  await searchFor("teapot");
  await expect(page).toHaveURL("/dashboard/tickets?q=teapot");
  await showing("Login page error");

  await searchFor("hermes");
  await showing("Shipping delay");

  await searchFor("#1");
  await expect(page).toHaveURL("/dashboard/tickets?q=%231");
  await showing("Broken lamp");

  await searchFor(lampEmail.slice(0, -5));
  await showing("Broken lamp");

  await searchFor("zebra");
  await expect(page.getByText("No ticket matches your search")).toBeVisible();
  await showing();

  await searchFor("teapot");
  const filters = page.getByRole("navigation", { name: "Filter tickets" });
  await filters.getByRole("link", { name: "Resolved", exact: true }).click();
  await expect(page).toHaveURL("/dashboard/tickets?q=teapot&status=resolved");
  await expect(page.getByText("No ticket matches your search")).toBeVisible();

  await search.getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL("/dashboard/tickets?status=resolved");
  await expect(page.getByText("No ticket matches these filters")).toBeVisible();

  await open(page, "/dashboard/tickets?q=%20%20");
  await showing(...subjects);
});
