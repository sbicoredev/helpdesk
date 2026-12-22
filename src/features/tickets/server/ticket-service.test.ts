import type { JwtPayload } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ActionError } from "~/server/actions/action-error";

const listTickets = vi.hoisted(() => vi.fn());
const findTicket = vi.hoisted(() => vi.fn());
const listMessages = vi.hoisted(() => vi.fn());
const listAssignees = vi.hoisted(() => vi.fn());
const saveTicket = vi.hoisted(() => vi.fn());
const countQueue = vi.hoisted(() => vi.fn());
const countFiledByDay = vi.hoisted(() => vi.fn());
const countResolvedByDay = vi.hoisted(() => vi.fn());
const countUnresolvedByAssignee = vi.hoisted(() => vi.fn());
const countUnresolvedByPriority = vi.hoisted(() => vi.fn());
const countTargetOutcomes = vi.hoisted(() => vi.fn());
const listDueTickets = vi.hoisted(() => vi.fn());
const listUnresolvedAssigned = vi.hoisted(() => vi.fn());
const listMessageAttachments = vi.hoisted(() => vi.fn());
vi.mock("~/features/attachments/server/repository", () => ({
  listMessageAttachments,
}));
vi.mock("./repository", () => ({
  countQueue,
  countTargetOutcomes,
  countFiledByDay,
  countResolvedByDay,
  countUnresolvedByAssignee,
  countUnresolvedByPriority,
  findTicket,
  listDueTickets,
  listUnresolvedAssigned,
  listAssignees,
  listMessages,
  listTickets,
  updateTicket: saveTicket,
}));
const tx = vi.hoisted(() => ({}));
vi.mock("~/server/db/client", () => ({
  withRls: (_claims: unknown, run: (tx: unknown) => unknown) => run(tx),
}));

const {
  getDashboard,
  getTicketConversation,
  getTicketPage,
  postMessage,
  updateTicket,
} = await import("./ticket-service");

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

describe("getDashboard", () => {
  beforeEach(() => {
    countQueue.mockResolvedValue({ open: 4, pending: 2, unassigned: 3 });
    countTargetOutcomes.mockResolvedValue({ firstReplyMet: 1 });
    listDueTickets.mockResolvedValue(rows(1));
    listUnresolvedAssigned.mockResolvedValue([]);
    listTickets.mockResolvedValue(rows(2));
    countFiledByDay.mockResolvedValue([]);
    countResolvedByDay.mockResolvedValue([]);
    countUnresolvedByPriority.mockResolvedValue([]);
    countUnresolvedByAssignee.mockResolvedValue([]);
    listAssignees.mockResolvedValue([{ userId: "user-id", name: "Dana" }]);
  });

  it("reads five of each list for the caller and their company", async () => {
    await getDashboard(claims, "org");

    expect(listDueTickets).toHaveBeenCalledWith({}, "org", 5);
    expect(listUnresolvedAssigned).toHaveBeenCalledWith(
      {},
      "org",
      "user-id",
      5
    );
    expect(listTickets).toHaveBeenCalledWith({}, "org", {
      limit: 5,
      offset: 0,
      filters: {},
      userId: "user-id",
    });
    expect(countTargetOutcomes).toHaveBeenCalledWith({}, "org", 30);
  });

  it("returns the counts and says where each listed target stands", async () => {
    const dashboard = await getDashboard(claims, "org");

    expect(dashboard.counts).toEqual({ open: 4, pending: 2, unassigned: 3 });
    expect(dashboard.outcomes).toEqual({ firstReplyMet: 1 });
    expect(dashboard.due[0]?.firstReply.kind).toBe("remaining");
    expect(dashboard.mine).toEqual([]);
    expect(dashboard.recent).toHaveLength(2);
    expect(dashboard.daily).toHaveLength(30);
    expect(dashboard.priorities).toHaveLength(4);
    expect(dashboard.workload.map(({ name }) => name)).toEqual([
      "Dana",
      "Unassigned",
    ]);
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
    listMessageAttachments.mockResolvedValue([]);
    listAssignees.mockResolvedValue([{ userId: "member", name: "Member" }]);

    const conversation = await getTicketConversation(claims, "org", "ticket");

    expect(findTicket).toHaveBeenCalledWith({}, "org", "ticket");
    expect(listMessages).toHaveBeenCalledWith({}, "org", "ticket");
    expect(listAssignees).toHaveBeenCalledWith({}, "org");
    expect(listMessageAttachments).toHaveBeenCalledWith({}, "org", ["message"]);
    expect(conversation?.messages).toEqual([
      { id: "message", attachments: [] },
    ]);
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

  it("lists each file under the message it was sent with", async () => {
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
      status: "open",
      pausedSince: null,
    });
    listMessages.mockResolvedValue([
      { id: "first" },
      { id: "second" },
      { id: "third" },
    ]);
    listAssignees.mockResolvedValue([]);
    const file = (id: string, messageId: string) => ({
      id,
      messageId,
      fileName: `${id}.pdf`,
      mimeType: "application/pdf",
      sizeBytes: 10,
    });
    listMessageAttachments.mockResolvedValue([
      file("a", "first"),
      file("b", "third"),
      file("c", "first"),
    ]);

    const conversation = await getTicketConversation(claims, "org", "ticket");

    expect(
      conversation?.messages.map((message) => [
        message.id,
        message.attachments.map((attachment) => attachment.id),
      ])
    ).toEqual([
      ["first", ["a", "c"]],
      ["second", []],
      ["third", ["b"]],
    ]);
    expect(conversation?.messages[0]?.attachments[0]).toEqual({
      id: "a",
      fileName: "a.pdf",
      mimeType: "application/pdf",
      sizeBytes: 10,
    });
  });

  it("is null, and reads no messages, when the ticket is not there", async () => {
    findTicket.mockResolvedValue(null);

    expect(await getTicketConversation(claims, "org", "ticket")).toBeNull();
    expect(listMessages).not.toHaveBeenCalled();
    expect(listAssignees).not.toHaveBeenCalled();
  });
});

describe("postMessage", () => {
  const execute = vi.fn();
  beforeEach(() => {
    execute.mockReset();
    Object.assign(tx, { execute });
  });
  afterEach(() => {
    Reflect.deleteProperty(tx, "execute");
  });

  it("sends the files as one uuid array parameter", async () => {
    await postMessage(claims, {
      ticketId: "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42",
      body: "Here",
      isInternal: false,
      attachmentIds: [
        "a8000000-0000-4000-8000-000000000001",
        "a8000000-0000-4000-8000-000000000002",
      ],
    });

    expect(JSON.stringify(execute.mock.calls[0]?.[0])).toContain(
      "{a8000000-0000-4000-8000-000000000001,a8000000-0000-4000-8000-000000000002}"
    );
  });

  it("sends an empty array when there are no files", async () => {
    await postMessage(claims, {
      ticketId: "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42",
      body: "Here",
      isInternal: true,
      attachmentIds: [],
    });

    expect(JSON.stringify(execute.mock.calls[0]?.[0])).toContain('"{}"');
  });

  it("explains a file that is no longer available", async () => {
    execute.mockRejectedValue(
      Object.assign(new Error("attachment unavailable"), {
        code: "P0002",
        constraint: "attachments_unavailable",
      })
    );

    await expect(
      postMessage(claims, {
        ticketId: "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42",
        body: "Here",
        isInternal: false,
        attachmentIds: ["a8000000-0000-4000-8000-000000000001"],
      })
    ).rejects.toThrow("no longer available");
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
