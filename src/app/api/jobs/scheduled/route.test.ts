import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "0123456789abcdef0123456789abcdef";
const env = vi.hoisted(() => ({ JOB_SECRET: undefined as string | undefined }));
const deliverDueEmails = vi.hoisted(() => vi.fn());
const reportError = vi.hoisted(() => vi.fn());

vi.mock("~/env/server", () => ({ serverEnv: env }));
vi.mock("~/features/email/server/deliver-due-emails", () => ({
  deliverDueEmails,
}));
vi.mock("~/lib/error-reporter", () => ({ reportError }));

const { POST } = await import("./route");

const call = (authorization?: string) =>
  POST(
    new Request("http://localhost/api/jobs/scheduled", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    })
  );

beforeEach(() => {
  vi.resetAllMocks();
  env.JOB_SECRET = SECRET;
});

describe("POST /api/jobs/scheduled", () => {
  it("refuses a request without the secret and does no work", async () => {
    expect((await call()).status).toBe(401);
    expect(deliverDueEmails).not.toHaveBeenCalled();
  });

  it("refuses a wrong secret", async () => {
    expect((await call("Bearer wrong")).status).toBe(401);
    expect(deliverDueEmails).not.toHaveBeenCalled();
  });

  it("refuses everything while no secret is configured", async () => {
    env.JOB_SECRET = undefined;
    expect((await call("Bearer ")).status).toBe(401);
    expect(deliverDueEmails).not.toHaveBeenCalled();
  });

  it("delivers due mail and reports the counts", async () => {
    deliverDueEmails.mockResolvedValue({ claimed: 3, sent: 2, failed: 1 });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      emails: { claimed: 3, sent: 2, failed: 1 },
    });
  });

  it("answers 500 without detail when the work fails, and reports it", async () => {
    deliverDueEmails.mockRejectedValue(new Error("db down: secret detail"));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain(
      "secret detail"
    );
    expect(reportError).toHaveBeenCalledOnce();
  });
});
