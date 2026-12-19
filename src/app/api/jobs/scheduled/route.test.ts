import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "0123456789abcdef0123456789abcdef";
const env = vi.hoisted(() => ({ JOB_SECRET: undefined as string | undefined }));
const deliverDueEmails = vi.hoisted(() => vi.fn());
const notifyMissedTargets = vi.hoisted(() => vi.fn());
const deleteStaleViewers = vi.hoisted(() => vi.fn());
const reportError = vi.hoisted(() => vi.fn());

vi.mock("~/env/server", () => ({ serverEnv: env }));
vi.mock("~/features/email/server/deliver-due-emails", () => ({
  deliverDueEmails,
}));
vi.mock("~/features/presence/server/delete-stale-viewers", () => ({
  deleteStaleViewers,
}));
vi.mock("~/features/response-targets/server/notify-missed-targets", () => ({
  notifyMissedTargets,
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
  deleteStaleViewers.mockResolvedValue({ removed: 0 });
});

describe("POST /api/jobs/scheduled", () => {
  it("refuses a request without the secret and does no work", async () => {
    expect((await call()).status).toBe(401);
    expect(deliverDueEmails).not.toHaveBeenCalled();
    expect(notifyMissedTargets).not.toHaveBeenCalled();
    expect(deleteStaleViewers).not.toHaveBeenCalled();
  });

  it("refuses a wrong secret", async () => {
    expect((await call("Bearer wrong")).status).toBe(401);
    expect(deliverDueEmails).not.toHaveBeenCalled();
  });

  it("refuses everything while no secret is configured", async () => {
    env.JOB_SECRET = undefined;
    expect((await call("Bearer ")).status).toBe(401);
    expect(deliverDueEmails).not.toHaveBeenCalled();
    expect(notifyMissedTargets).not.toHaveBeenCalled();
  });

  it("delivers due mail, announces missed targets, forgets stale viewers and reports all three", async () => {
    deliverDueEmails.mockResolvedValue({ claimed: 3, sent: 2, failed: 1 });
    notifyMissedTargets.mockResolvedValue({ notified: 4 });
    deleteStaleViewers.mockResolvedValue({ removed: 5 });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      emails: { claimed: 3, sent: 2, failed: 1 },
      targets: { notified: 4 },
      viewers: { removed: 5 },
    });
  });

  it("answers 500 without detail when the work fails, and reports it", async () => {
    deliverDueEmails.mockRejectedValue(new Error("db down: secret detail"));
    notifyMissedTargets.mockResolvedValue({ notified: 0 });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain(
      "secret detail"
    );
    expect(reportError).toHaveBeenCalledOnce();
  });

  it("still announces missed targets when mail fails", async () => {
    deliverDueEmails.mockRejectedValue(new Error("smtp down"));
    notifyMissedTargets.mockResolvedValue({ notified: 2 });

    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(notifyMissedTargets).toHaveBeenCalledOnce();
  });

  it("still delivers mail when announcing fails, and reports each failure", async () => {
    deliverDueEmails.mockResolvedValue({ claimed: 1, sent: 1, failed: 0 });
    notifyMissedTargets.mockRejectedValue(new Error("db down"));

    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(deliverDueEmails).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledOnce();

    deliverDueEmails.mockRejectedValue(new Error("smtp down"));
    await call(`Bearer ${SECRET}`);
    expect(reportError).toHaveBeenCalledTimes(3);
  });

  it("still delivers mail and announces targets when forgetting viewers fails", async () => {
    deliverDueEmails.mockResolvedValue({ claimed: 1, sent: 1, failed: 0 });
    notifyMissedTargets.mockResolvedValue({ notified: 1 });
    deleteStaleViewers.mockRejectedValue(new Error("db down"));

    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(deliverDueEmails).toHaveBeenCalledOnce();
    expect(notifyMissedTargets).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledOnce();
  });

  it("still forgets stale viewers when mail fails", async () => {
    deliverDueEmails.mockRejectedValue(new Error("smtp down"));
    notifyMissedTargets.mockResolvedValue({ notified: 0 });

    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(deleteStaleViewers).toHaveBeenCalledOnce();
  });
});
