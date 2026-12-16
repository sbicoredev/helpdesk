import { describe, expect, it } from "vitest";

import { hashTicketToken, isTicketToken } from "./ticket-token";

const HEX_SHA256 = /^[0-9a-f]{64}$/u;
const TOKEN = "Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3_-Zq9Ab3";

describe("isTicketToken", () => {
  it("accepts 43 url-safe characters", () => {
    expect(isTicketToken(TOKEN)).toBe(true);
  });

  it.each([
    ["too short", TOKEN.slice(1)],
    ["too long", `${TOKEN}A`],
    ["padded", `${TOKEN.slice(1)}=`],
    ["standard base64", TOKEN.replace("_", "/")],
    ["a space", ` ${TOKEN.slice(1)}`],
    ["a line break at the end", `${TOKEN}\n`],
    ["empty", ""],
  ])("refuses %s", (_name, value) => {
    expect(isTicketToken(value)).toBe(false);
  });
});

describe("hashTicketToken", () => {
  it("is the SHA-256 of the token text, as 64 hex characters", () => {
    expect(hashTicketToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    expect(hashTicketToken(TOKEN)).toMatch(HEX_SHA256);
  });
});
