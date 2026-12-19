import { beforeEach, describe, expect, it, vi } from "vitest";

const APP_URL = "https://helpdesk.example.test";
const TICKET = "a7000000-0000-4000-8000-000000000001";
const env = vi.hoisted(() => ({ RATE_LIMIT_ENABLED: true }));
const getCurrentSession = vi.hoisted(() => vi.fn());
const getCurrentMembership = vi.hoisted(() => vi.fn());
const rateLimitResponse = vi.hoisted(() => vi.fn());
const reportPresence = vi.hoisted(() => vi.fn());
const limiter = vi.hoisted(() => ({ name: "presence limiter" }));

vi.mock("~/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_APP_URL: "https://helpdesk.example.test/" },
}));
vi.mock("~/env/server", () => ({ serverEnv: env }));
vi.mock("~/server/auth/get-current-session", () => ({ getCurrentSession }));
vi.mock("~/server/auth/get-current-membership", () => ({
  getCurrentMembership,
}));
vi.mock("~/server/rate-limit/policies", () => ({
  getPresenceRateLimit: () => limiter,
}));
vi.mock("~/server/rate-limit/respond", () => ({ rateLimitResponse }));
vi.mock("~/features/presence/server/presence-service", () => ({
  reportPresence,
}));

const { POST } = await import("./route");

const claims = { sub: "user-id" };
const call = ({
  origin = APP_URL as string | null,
  ticketId = TICKET,
  body = JSON.stringify({ isReplying: false }) as string,
} = {}) =>
  POST(
    new Request(`${APP_URL}/api/tickets/${ticketId}/presence`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(origin ? { origin } : {}),
      },
      body,
    }),
    { params: Promise.resolve({ ticketId }) }
  );

beforeEach(() => {
  vi.resetAllMocks();
  env.RATE_LIMIT_ENABLED = true;
  getCurrentSession.mockResolvedValue({ user: { id: "user-id" }, claims });
  getCurrentMembership.mockResolvedValue({ organizationId: "org" });
  rateLimitResponse.mockResolvedValue(null);
  reportPresence.mockResolvedValue({
    viewers: [
      {
        userId: "a7000000-0000-4000-8000-000000000002",
        name: "Bob",
        isReplying: true,
      },
    ],
    updatedAt: "2026-12-19T10:00:00.000Z",
  });
});

describe("POST /api/tickets/[ticketId]/presence", () => {
  it("refuses a call from another site before reading the session", async () => {
    const response = await call({ origin: "https://evil.example.test" });

    expect(response.status).toBe(403);
    expect(getCurrentSession).not.toHaveBeenCalled();
    expect(reportPresence).not.toHaveBeenCalled();
  });

  it("refuses a call that names no origin", async () => {
    expect((await call({ origin: null })).status).toBe(403);
    expect(getCurrentSession).not.toHaveBeenCalled();
  });

  it("refuses an origin that only starts with the app's address", async () => {
    const response = await call({ origin: `${APP_URL}.evil.example.test` });

    expect(response.status).toBe(403);
  });

  it("answers 401 without a session and writes nothing", async () => {
    getCurrentSession.mockResolvedValue(null);

    expect((await call()).status).toBe(401);
    expect(rateLimitResponse).not.toHaveBeenCalled();
    expect(reportPresence).not.toHaveBeenCalled();
  });

  it("limits each call once, per member", async () => {
    await call();

    expect(rateLimitResponse).toHaveBeenCalledOnce();
    expect(rateLimitResponse).toHaveBeenCalledWith(limiter, "user-id");
  });

  it("passes the limiter's own refusal on and writes nothing", async () => {
    rateLimitResponse.mockResolvedValue(
      new Response("Too Many Requests", { status: 429 })
    );

    expect((await call()).status).toBe(429);
    expect(reportPresence).not.toHaveBeenCalled();
  });

  it("does not limit while rate limiting is off", async () => {
    env.RATE_LIMIT_ENABLED = false;

    expect((await call()).status).toBe(200);
    expect(rateLimitResponse).not.toHaveBeenCalled();
  });

  it("answers 403 to a signed-in user who belongs to no company", async () => {
    getCurrentMembership.mockResolvedValue(null);

    expect((await call()).status).toBe(403);
    expect(reportPresence).not.toHaveBeenCalled();
  });

  it("answers 404 for a ticket that is not in the caller's company, as for a missing one", async () => {
    reportPresence.mockResolvedValue(null);

    const response = await call();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("answers 404 for an id that is not a ticket id, without asking the database", async () => {
    expect((await call({ ticketId: "not-a-uuid" })).status).toBe(404);
    expect(reportPresence).not.toHaveBeenCalled();
  });

  it.each([
    ["not json", "{"],
    ["no flag", "{}"],
    ["a flag that is not a boolean", '{"isReplying":"yes"}'],
  ])("answers 400 to a body that is %s", async (_name, body) => {
    expect((await call({ body })).status).toBe(400);
    expect(reportPresence).not.toHaveBeenCalled();
  });

  it("records the caller in their own company and answers who else is there, uncached", async () => {
    const response = await call({
      body: JSON.stringify({ isReplying: true }),
    });

    expect(reportPresence).toHaveBeenCalledWith(claims, "org", TICKET, true);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      viewers: [
        {
          userId: "a7000000-0000-4000-8000-000000000002",
          name: "Bob",
          isReplying: true,
        },
      ],
      updatedAt: "2026-12-19T10:00:00.000Z",
    });
  });
});
