import { createHash } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const env = { RATE_LIMIT_ENABLED: true };
vi.mock("~/env/server", () => ({ serverEnv: env }));
vi.mock("~/server/get-ip", () => ({ getIP: async () => "9.9.9.9" }));

const checkRateLimit = vi.fn();
vi.mock("~/server/rate-limit/check", () => ({ checkRateLimit }));

const ipLimiter = { name: "ip" };
const linkLimiter = { name: "link" };
vi.mock("~/server/rate-limit/policies", () => ({
  getAuthRoutesRateLimit: vi.fn(),
  getGeneralRateLimit: vi.fn(),
  getTicketReplyIpRateLimit: () => ipLimiter,
  getTicketReplyLinkRateLimit: () => linkLimiter,
  getTicketSubmissionRateLimit: vi.fn(),
}));

const { ticketReplyRateLimitMiddleware } = await import("./rate-limit");
const { ActionError } = await import("../action-error");

const allowed = { ok: true, result: {} };
const refused = { ok: false, reason: "rate_limited", result: {} };

const run = (clientInput: unknown) => {
  const next = vi.fn(async () => "passed");
  // The middleware only reads `next` and `clientInput`.
  const call = ticketReplyRateLimitMiddleware as unknown as (args: {
    next: typeof next;
    clientInput: unknown;
  }) => Promise<unknown>;
  return { next, result: call({ next, clientInput }) };
};

describe("ticketReplyRateLimitMiddleware", () => {
  beforeEach(() => {
    checkRateLimit.mockReset();
    env.RATE_LIMIT_ENABLED = true;
  });

  it("counts the address and the link, and lets the request through", async () => {
    checkRateLimit.mockResolvedValue(allowed);
    const { next, result } = run({ token: "abc", body: "hi" });
    await expect(result).resolves.toBe("passed");
    expect(next).toHaveBeenCalledOnce();
    expect(checkRateLimit).toHaveBeenNthCalledWith(1, ipLimiter, "9.9.9.9");
  });

  it("keys the link by a hash so the token never reaches Redis", async () => {
    checkRateLimit.mockResolvedValue(allowed);
    await run({ token: "secret-token", body: "hi" }).result;
    const hash = createHash("sha256").update("secret-token").digest("hex");
    expect(checkRateLimit).toHaveBeenNthCalledWith(
      2,
      linkLimiter,
      `link:${hash}`
    );
    expect(JSON.stringify(checkRateLimit.mock.calls)).not.toContain(
      "secret-token"
    );
  });

  it("refuses when the address is over its limit, without counting the link", async () => {
    checkRateLimit.mockResolvedValueOnce(refused);
    const { next, result } = run({ token: "abc" });
    await expect(result).rejects.toBeInstanceOf(ActionError);
    expect(next).not.toHaveBeenCalled();
    expect(checkRateLimit).toHaveBeenCalledOnce();
  });

  it("refuses when the link is over its limit", async () => {
    checkRateLimit
      .mockResolvedValueOnce(allowed)
      .mockResolvedValueOnce(refused);
    const { next, result } = run({ token: "abc" });
    await expect(result).rejects.toBeInstanceOf(ActionError);
    expect(next).not.toHaveBeenCalled();
  });

  it("refuses when the limiter backend is down", async () => {
    checkRateLimit.mockResolvedValue({
      ok: false,
      reason: "backend_unavailable",
    });
    await expect(run({ token: "abc" }).result).rejects.toBeInstanceOf(
      ActionError
    );
  });

  it.each([
    ["no input", undefined],
    ["a null input", null],
    ["no token", { body: "hi" }],
    ["a token that is not text", { token: 42 }],
  ])("counts only the address for %s", async (_name, input) => {
    checkRateLimit.mockResolvedValue(allowed);
    await expect(run(input).result).resolves.toBe("passed");
    expect(checkRateLimit).toHaveBeenCalledOnce();
  });

  it("does nothing when rate limiting is switched off", async () => {
    env.RATE_LIMIT_ENABLED = false;
    await expect(run({ token: "abc" }).result).resolves.toBe("passed");
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});
