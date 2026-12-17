import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

const insertCustomerReply = vi.fn();
const insertLinkRenewal = vi.fn();
const findUnusableLinkCompany = vi.fn();
vi.mock("./repository", () => ({
  findPublicWorkspace: vi.fn(),
  findTicketThread: vi.fn(),
  findUnusableLinkCompany,
  insertCustomerReply,
  insertLinkRenewal,
  insertTicket: vi.fn(),
}));

const { getUnusableLinkCompany, renewTicketLink, replyToTicket } = await import(
  "./portal-service"
);
const { LINK_CLOSED_MESSAGE } = await import("./reply-error");

const TOKEN = "A".repeat(43);
const SHA256_HEX = /^[0-9a-f]{64}$/u;

describe("replyToTicket", () => {
  beforeEach(() => {
    insertCustomerReply.mockReset();
  });

  it("stores the reply under the hash of the token, never the token", async () => {
    insertCustomerReply.mockResolvedValue(undefined);
    await replyToTicket({ token: TOKEN, body: "Still broken" });
    expect(insertCustomerReply).toHaveBeenCalledOnce();
    const [hash, body] = insertCustomerReply.mock.calls[0] ?? [];
    expect(hash).toMatch(SHA256_HEX);
    expect(hash).not.toContain(TOKEN);
    expect(body).toBe("Still broken");
  });

  it("refuses a token that cannot be a link without asking the database", async () => {
    await expect(
      replyToTicket({ token: "short", body: "Hello" })
    ).rejects.toMatchObject({
      message: LINK_CLOSED_MESSAGE,
    });
    expect(insertCustomerReply).not.toHaveBeenCalled();
  });

  it("turns a closed link into a message the customer can act on", async () => {
    insertCustomerReply.mockImplementation(() => {
      throw new Error("Failed query", { cause: { code: "P0002" } });
    });
    const failure = await replyToTicket({ token: TOKEN, body: "Hello" }).catch(
      (error: unknown) => error
    );
    expect(failure).toBeInstanceOf(ActionError);
    expect((failure as ActionError).message).toBe(LINK_CLOSED_MESSAGE);
  });

  it("lets an unexpected failure through to be reported", async () => {
    const boom = new Error("connection lost");
    insertCustomerReply.mockImplementation(() => {
      throw boom;
    });
    await expect(replyToTicket({ token: TOKEN, body: "Hello" })).rejects.toBe(
      boom
    );
  });
});

describe("renewTicketLink", () => {
  beforeEach(() => {
    insertLinkRenewal.mockReset();
  });

  it("asks for the new link under the hash of the token and says a mail was queued", async () => {
    insertLinkRenewal.mockResolvedValue(undefined);
    await expect(renewTicketLink({ token: TOKEN })).resolves.toBe(true);
    const [hash] = insertLinkRenewal.mock.calls[0] ?? [];
    expect(hash).toMatch(SHA256_HEX);
  });

  it("answers a token that cannot be a link without asking the database", async () => {
    await expect(renewTicketLink({ token: "short" })).resolves.toBe(false);
    expect(insertLinkRenewal).not.toHaveBeenCalled();
  });

  it("does not tell a link that works or does not exist from one that was renewed", async () => {
    insertLinkRenewal.mockImplementation(() => {
      throw new Error("Failed query", { cause: { code: "P0002" } });
    });
    await expect(renewTicketLink({ token: TOKEN })).resolves.toBe(false);
  });

  it("tells the customer when the hourly limit is reached", async () => {
    insertLinkRenewal.mockImplementation(() => {
      throw new Error("Failed query", {
        cause: { code: "54000", constraint: "ticket_link_renewal_limit" },
      });
    });
    const failure = await renewTicketLink({ token: TOKEN }).catch(
      (error: unknown) => error
    );
    expect(failure).toBeInstanceOf(ActionError);
    expect((failure as ActionError).message).toContain("try again in an hour");
  });

  it("lets an unexpected failure through to be reported", async () => {
    const boom = new Error("connection lost");
    insertLinkRenewal.mockImplementation(() => {
      throw boom;
    });
    await expect(renewTicketLink({ token: TOKEN })).rejects.toBe(boom);
  });
});

describe("getUnusableLinkCompany", () => {
  beforeEach(() => {
    findUnusableLinkCompany.mockReset();
  });

  it("returns the company the database names", async () => {
    findUnusableLinkCompany.mockResolvedValue("Acme Support");
    await expect(getUnusableLinkCompany(TOKEN)).resolves.toBe("Acme Support");
  });

  it("does not ask about a token that cannot be a link", async () => {
    await expect(getUnusableLinkCompany("not-a-token")).resolves.toBeNull();
    expect(findUnusableLinkCompany).not.toHaveBeenCalled();
  });
});
