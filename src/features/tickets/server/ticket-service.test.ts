import type { JwtPayload } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listTickets = vi.hoisted(() => vi.fn());
vi.mock("./repository", () => ({ listTickets }));
vi.mock("~/server/db/client", () => ({
  withRls: (_claims: unknown, run: (tx: unknown) => unknown) => run({}),
}));

const { getTicketPage } = await import("./ticket-service");

const claims = { sub: "user-id" } as JwtPayload;
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ number: i }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getTicketPage", () => {
  it("asks for one row more than a page and starts after the earlier pages", async () => {
    listTickets.mockResolvedValue([]);

    await getTicketPage(claims, "org", 3);

    expect(listTickets).toHaveBeenCalledWith({}, "org", {
      limit: 26,
      offset: 50,
    });
  });

  it("says there is an older page when the extra row comes back, and does not show it", async () => {
    listTickets.mockResolvedValue(rows(26));

    const page = await getTicketPage(claims, "org", 1);

    expect(page.tickets).toHaveLength(25);
    expect(page.hasOlder).toBe(true);
  });

  it("is the last page when the extra row is missing", async () => {
    listTickets.mockResolvedValue(rows(25));

    const page = await getTicketPage(claims, "org", 2);

    expect(page.tickets).toHaveLength(25);
    expect(page.hasOlder).toBe(false);
  });
});
