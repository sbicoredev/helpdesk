import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPresence } from "./use-ticket-presence";

const TICKET_ID = "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42";
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("fetchPresence", () => {
  it("posts whether the member is replying, uncached, and parses the answer", async () => {
    const body = {
      viewers: [
        {
          userId: "0b8e0f6e-62c6-4a0c-8d3b-6f2d1f0b9a11",
          name: "Bob",
          isReplying: true,
        },
      ],
      updatedAt: "2026-12-19T10:00:00.000Z",
    };
    fetchMock.mockResolvedValue(Response.json(body));
    const controller = new AbortController();

    const result = await fetchPresence(TICKET_ID, true, controller.signal);

    expect(result).toEqual(body);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `/api/tickets/${TICKET_ID}/presence`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isReplying: true }),
        cache: "no-store",
        signal: controller.signal,
      }
    );
  });

  it("throws when the server refuses", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));

    await expect(fetchPresence(TICKET_ID, false)).rejects.toThrow(
      "Presence check failed with status 429."
    );
  });

  it("throws on an answer of the wrong shape", async () => {
    fetchMock.mockResolvedValue(Response.json({ viewers: "nobody" }));

    await expect(fetchPresence(TICKET_ID, false)).rejects.toThrow();
  });
});
