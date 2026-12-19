import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findTicketUpdatedAt = vi.hoisted(() => vi.fn());
const recordViewer = vi.hoisted(() => vi.fn());
const listOtherViewers = vi.hoisted(() => vi.fn());
vi.mock("./repository", () => ({
  findTicketUpdatedAt,
  listOtherViewers,
  recordViewer,
}));
vi.mock("~/server/db/client", () => ({
  withRls: (_claims: unknown, run: (tx: unknown) => unknown) => run({}),
}));

const { reportPresence } = await import("./presence-service");

const claims = { sub: "user-id" } as JwtPayload;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("reportPresence", () => {
  it("records the caller as the viewer and answers who else is there and when the ticket changed", async () => {
    const updatedAt = new Date("2026-12-19T10:00:00.123Z");
    findTicketUpdatedAt.mockResolvedValue(updatedAt);
    listOtherViewers.mockResolvedValue([
      { userId: "colleague", name: "Bob", isReplying: true },
    ]);

    const answer = await reportPresence(claims, "org", "ticket", true);

    expect(recordViewer).toHaveBeenCalledWith(
      {},
      { organizationId: "org", ticketId: "ticket", userId: "user-id" },
      true
    );
    expect(listOtherViewers).toHaveBeenCalledWith(
      {},
      "org",
      "ticket",
      "user-id"
    );
    expect(answer).toEqual({
      viewers: [{ userId: "colleague", name: "Bob", isReplying: true }],
      updatedAt: "2026-12-19T10:00:00.123Z",
    });
  });

  it("is null and writes nothing when the ticket is not in the caller's company", async () => {
    findTicketUpdatedAt.mockResolvedValue(null);

    expect(await reportPresence(claims, "org", "ticket", false)).toBeNull();
    expect(recordViewer).not.toHaveBeenCalled();
    expect(listOtherViewers).not.toHaveBeenCalled();
  });
});
