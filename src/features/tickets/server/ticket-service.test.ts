import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

const listTickets = vi.hoisted(() => vi.fn());
const findTicket = vi.hoisted(() => vi.fn());
const listMessages = vi.hoisted(() => vi.fn());
const listAssignees = vi.hoisted(() => vi.fn());
const saveTicket = vi.hoisted(() => vi.fn());
const countQueue = vi.hoisted(() => vi.fn());
vi.mock("./repository", () => ({
  countQueue,
  findTicket,
  listAssignees,
  listMessages,
  listTickets,
  updateTicket: saveTicket,
}));
vi.mock("~/server/db/client", () => ({
  withRls: (_claims: unknown, run: (tx: unknown) => unknown) => run({}),
}));

const { getQueueCounts, getTicketConversation, getTicketPage, updateTicket } =
  await import("./ticket-service");

const claims = { sub: "user-id" } as JwtPayload;
/** What the repository returns for a ticket, filed an hour ago. */
const clocks = () => {
  const filed = Date.now() - 3_600_000;
  return {
    status: "open" as const,
    firstResponseDueAt: new Date(filed + 8 * 3_600_000),
    firstRespondedAt: null,
    resolutionDueAt: new Date(filed + 72 * 3_600_000),
    resolvedAt: null,
    pausedSince: null,
  };
};
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `ticket-${i}`,
    number: i,
    subject: "Subject",
    requesterName: "Pat",
    requesterEmail: "pat@example.test",
    priority: "normal" as const,
    assigneeName: null,
    updatedAt: new Date(),
    ...clocks(),
  }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getTicketPage", () => {
  it("asks for one row more than a page and starts after the earlier pages", async () => {
    listTickets.mockResolvedValue([]);

    await getTicketPage(claims, "org", 3, {});

    expect(listTickets).toHaveBeenCalledWith({}, "org", {
      limit: 26,
      offset: 50,
      filters: {},
      userId: "user-id",
    });
  });

  it('passes the filters on, with the signed-in user for "mine"', async () => {
    listTickets.mockResolvedValue([]);

    await getTicketPage(claims, "org", 1, { status: "open", assignee: "me" });

    expect(listTickets).toHaveBeenCalledWith({}, "org", {
      limit: 26,
      offset: 0,
      filters: { status: "open", assignee: "me" },
      userId: "user-id",
    });
  });

  it("says there is an older page when the extra row comes back, and does not show it", async () => {
    listTickets.mockResolvedValue(rows(26));

    const page = await getTicketPage(claims, "org", 1, {});

    expect(page.tickets).toHaveLength(25);
    expect(page.hasOlder).toBe(true);
  });

  it("shows where both targets of each ticket stand, and none of the raw columns", async () => {
    listTickets.mockResolvedValue(rows(1));

    const [ticket] = (await getTicketPage(claims, "org", 1, {})).tickets;

    expect(ticket?.firstReply).toEqual({
      kind: "remaining",
      seconds: expect.closeTo(7 * 3600, -1),
    });
    expect(ticket?.resolution).toEqual({
      kind: "remaining",
      seconds: expect.closeTo(71 * 3600, -1),
    });
    expect(ticket).not.toHaveProperty("firstResponseDueAt");
    expect(ticket).not.toHaveProperty("pausedSince");
  });

  it("is the last page when the extra row is missing", async () => {
    listTickets.mockResolvedValue(rows(25));

    const page = await getTicketPage(claims, "org", 2, {});

    expect(page.tickets).toHaveLength(25);
    expect(page.hasOlder).toBe(false);
  });
});

describe("getQueueCounts", () => {
  it("reads the counts of the caller's company", async () => {
    countQueue.mockResolvedValue({ open: 4, pending: 2, unassigned: 3 });

    expect(await getQueueCounts(claims, "org")).toEqual({
      open: 4,
      pending: 2,
      unassigned: 3,
    });
    expect(countQueue).toHaveBeenCalledWith({}, "org");
  });
});

describe("getTicketConversation", () => {
  it("reads the ticket, its messages and the people it can go to, for the caller's company", async () => {
    findTicket.mockResolvedValue({
      id: "ticket",
      number: 4,
      subject: "Subject",
      requesterName: "Pat",
      requesterEmail: "pat@example.test",
      priority: "normal",
      assigneeId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...clocks(),
      status: "pending",
      pausedSince: new Date(Date.now() - 1000),
    });
    listMessages.mockResolvedValue([{ id: "message" }]);
    listAssignees.mockResolvedValue([{ userId: "member", name: "Member" }]);

    const conversation = await getTicketConversation(claims, "org", "ticket");

    expect(findTicket).toHaveBeenCalledWith({}, "org", "ticket");
    expect(listMessages).toHaveBeenCalledWith({}, "org", "ticket");
    expect(listAssignees).toHaveBeenCalledWith({}, "org");
    expect(conversation?.messages).toEqual([{ id: "message" }]);
    expect(conversation?.assignees).toEqual([
      { userId: "member", name: "Member" },
    ]);
    expect(conversation?.ticket).toMatchObject({
      id: "ticket",
      number: 4,
      status: "pending",
      firstReply: { kind: "remaining" },
      resolution: { kind: "paused" },
    });
    expect(conversation?.ticket).not.toHaveProperty("resolutionDueAt");
  });

  it("is null, and reads no messages, when the ticket is not there", async () => {
    findTicket.mockResolvedValue(null);

    expect(await getTicketConversation(claims, "org", "ticket")).toBeNull();
    expect(listMessages).not.toHaveBeenCalled();
    expect(listAssignees).not.toHaveBeenCalled();
  });
});

describe("updateTicket", () => {
  const ticketId = "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42";

  it("passes the changes on without the ticket id", async () => {
    saveTicket.mockResolvedValue(true);

    await updateTicket(claims, "org", {
      ticketId,
      priority: "high",
      assigneeId: null,
    });

    expect(saveTicket).toHaveBeenCalledWith({}, "org", ticketId, {
      priority: "high",
      assigneeId: null,
    });
  });

  it("says so when no ticket of the company matched", async () => {
    saveTicket.mockResolvedValue(false);

    await expect(
      updateTicket(claims, "org", { ticketId, status: "resolved" })
    ).rejects.toThrow(new ActionError("That ticket no longer exists."));
  });

  it("explains an assignee from another company", async () => {
    saveTicket.mockRejectedValue(
      Object.assign(new Error("database error"), {
        code: "23514",
        constraint: "tickets_assignee_member",
      })
    );

    await expect(
      updateTicket(claims, "org", { ticketId, assigneeId: ticketId })
    ).rejects.toThrow("That person is not in your workspace.");
  });
});
