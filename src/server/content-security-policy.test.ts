import { afterEach, describe, expect, it, vi } from "vitest";

import { contentSecurityPolicy } from "./content-security-policy";

const directive = (policy: string, name: string) =>
  policy.split("; ").find((part) => part.startsWith(`${name} `));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("contentSecurityPolicy", () => {
  it("lets nothing frame the page", () => {
    expect(directive(contentSecurityPolicy(), "frame-ancestors")).toBe(
      "frame-ancestors 'none'"
    );
  });

  it("lets the listed sites frame it", () => {
    const policy = contentSecurityPolicy([
      "https://example.com",
      "https://shop.example.com:8443",
    ]);
    expect(directive(policy, "frame-ancestors")).toBe(
      "frame-ancestors https://example.com https://shop.example.com:8443"
    );
  });

  it("allows eval in development only", () => {
    expect(contentSecurityPolicy()).not.toContain("'unsafe-eval'");
    vi.stubEnv("NODE_ENV", "development");
    expect(directive(contentSecurityPolicy(), "script-src")).toBe(
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    );
  });
});
