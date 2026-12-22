import { describe, expect, it } from "vitest";

import { isFrameOrigin } from "./frame-origin";

describe("isFrameOrigin", () => {
  it.each([
    "https://example.com",
    "https://www.example.co.uk",
    "https://shop.example.com:8443",
    "https://xn--bcher-kva.example",
  ])("accepts %s", (origin) => {
    expect(isFrameOrigin(origin, false)).toBe(true);
  });

  it.each([
    "",
    "*",
    "https:",
    "example.com",
    "https://*.example.com",
    "https://example.com/",
    "https://example.com/contact",
    "https://example.com?a=1",
    "https://user@example.com",
    "https://example.com https://evil.test",
    "https://example.com;script-src *",
    "https://example.com,https://evil.test",
    "https://example.com\nhttps://evil.test",
    "https://-example.com",
    "https://example.com:99999",
    "https://bücher.example",
    "HTTPS://EXAMPLE.COM",
    "http://example.com",
    "ftp://example.com",
    `https://${"a".repeat(270)}.com`,
  ])("refuses %s", (origin) => {
    expect(isFrameOrigin(origin, true)).toBe(false);
  });

  it("accepts http only for localhost, and only when allowed", () => {
    expect(isFrameOrigin("http://localhost:5173", true)).toBe(true);
    expect(isFrameOrigin("http://localhost", true)).toBe(true);
    expect(isFrameOrigin("http://localhost:5173", false)).toBe(false);
    expect(isFrameOrigin("http://localhost.example.com", true)).toBe(false);
  });
});
