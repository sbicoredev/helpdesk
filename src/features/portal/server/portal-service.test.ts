import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

const insertCustomerReply = vi.fn();
vi.mock("./repository", () => ({
  findPublicWorkspace: vi.fn(),
  findTicketThread: vi.fn(),
  insertCustomerReply,
  insertTicket: vi.fn(),
}));

const { replyToTicket } = await import("./portal-service");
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
