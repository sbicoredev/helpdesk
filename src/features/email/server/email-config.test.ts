import { describe, expect, it } from "vitest";

import { resolveEmailConfig } from "./email-config";

describe("resolveEmailConfig", () => {
  it("uses Brevo when a key is set", () => {
    expect(
      resolveEmailConfig({
        NODE_ENV: "production",
        BREVO_API_KEY: "key",
        EMAIL_FROM_ADDRESS: "help@acme.test",
      })
    ).toEqual({ transport: "brevo", apiKey: "key", from: "help@acme.test" });
  });

  it("prefers Brevo over a mail catcher when both are set", () => {
    const config = resolveEmailConfig({
      NODE_ENV: "development",
      BREVO_API_KEY: "key",
      MAILPIT_URL: "http://mail.test",
    });
    expect(config.transport).toBe("brevo");
  });

  it("falls back to the local mail catcher outside production", () => {
    expect(resolveEmailConfig({ NODE_ENV: "development" })).toEqual({
      transport: "mailpit",
      url: "http://127.0.0.1:54324",
      from: "helpdesk@example.com",
    });
  });

  it("uses a configured mail catcher and sender anywhere", () => {
    expect(
      resolveEmailConfig({
        NODE_ENV: "production",
        EMAIL_FROM_ADDRESS: "help@acme.test",
        MAILPIT_URL: "http://host.docker.internal:54324",
      })
    ).toEqual({
      transport: "mailpit",
      url: "http://host.docker.internal:54324",
      from: "help@acme.test",
    });
  });

  it("never falls back to localhost in production", () => {
    expect(() =>
      resolveEmailConfig({
        NODE_ENV: "production",
        EMAIL_FROM_ADDRESS: "help@acme.test",
      })
    ).toThrow("BREVO_API_KEY");
  });

  it("needs a sender address in production", () => {
    expect(() =>
      resolveEmailConfig({ NODE_ENV: "production", BREVO_API_KEY: "key" })
    ).toThrow("EMAIL_FROM_ADDRESS");
  });
});
