import { beforeEach, describe, expect, it, vi } from "vitest";

const repository = vi.hoisted(() => ({
  claimDueEmails: vi.fn(),
  markEmailSent: vi.fn(),
  markEmailFailed: vi.fn(),
}));
const sendEmail = vi.hoisted(() => vi.fn());
const reportError = vi.hoisted(() => vi.fn());

vi.mock("./repository", () => repository);
vi.mock("~/lib/error-reporter", () => ({ reportError }));
vi.mock("./transport", () => ({
  EmailSendError: class extends Error {},
  sendEmail,
}));

const { deliverDueEmails } = await import("./deliver-due-emails");
const { EmailSendError } = await import("./transport");

const mail = (id: string) => ({
  id,
  kind: "invitation" as const,
  recipient: `${id}@example.test`,
  attempts: 1,
  organizationName: "Acme",
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("deliverDueEmails", () => {
  it("sends each claimed mail and marks it sent", async () => {
    repository.claimDueEmails.mockResolvedValue([mail("a"), mail("b")]);
    sendEmail.mockResolvedValue(undefined);

    await expect(deliverDueEmails()).resolves.toEqual({
      claimed: 2,
      sent: 2,
      failed: 0,
    });
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "a@example.test" })
    );
    expect(repository.markEmailSent).toHaveBeenCalledTimes(2);
    expect(repository.markEmailFailed).not.toHaveBeenCalled();
  });

  it("does nothing when nothing is due", async () => {
    repository.claimDueEmails.mockResolvedValue([]);
    await expect(deliverDueEmails()).resolves.toEqual({
      claimed: 0,
      sent: 0,
      failed: 0,
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("records the provider's reason and carries on with the rest", async () => {
    repository.claimDueEmails.mockResolvedValue([mail("a"), mail("b")]);
    sendEmail
      .mockRejectedValueOnce(new EmailSendError("Brevo HTTP 503"))
      .mockResolvedValueOnce(undefined);

    await expect(deliverDueEmails()).resolves.toEqual({
      claimed: 2,
      sent: 1,
      failed: 1,
    });
    expect(repository.markEmailFailed).toHaveBeenCalledWith(
      "a",
      "Brevo HTTP 503"
    );
    expect(repository.markEmailSent).toHaveBeenCalledWith("b");
  });

  it("names a network failure by its cause, without the address", async () => {
    repository.claimDueEmails.mockResolvedValue([mail("a")]);
    sendEmail.mockRejectedValue(
      new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } })
    );

    await deliverDueEmails();
    expect(repository.markEmailFailed).toHaveBeenCalledWith(
      "a",
      "TypeError ECONNREFUSED"
    );
  });

  it("names a timeout", async () => {
    repository.claimDueEmails.mockResolvedValue([mail("a")]);
    sendEmail.mockRejectedValue(
      Object.assign(new Error("timed out"), { name: "TimeoutError" })
    );

    await deliverDueEmails();
    expect(repository.markEmailFailed).toHaveBeenCalledWith(
      "a",
      "TimeoutError"
    );
  });

  it("never records a delivered mail as failed when the bookkeeping fails", async () => {
    repository.claimDueEmails.mockResolvedValue([mail("a")]);
    sendEmail.mockResolvedValue(undefined);
    repository.markEmailSent.mockRejectedValue(new Error("db down"));

    await expect(deliverDueEmails()).resolves.toEqual({
      claimed: 1,
      sent: 0,
      failed: 1,
    });
    expect(repository.markEmailFailed).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalled();
  });

  it("does not log addresses", async () => {
    repository.claimDueEmails.mockResolvedValue([mail("a")]);
    sendEmail.mockRejectedValue(new EmailSendError("Brevo HTTP 500"));

    await deliverDueEmails();
    expect(JSON.stringify(reportError.mock.calls)).not.toContain(
      "@example.test"
    );
  });
});
