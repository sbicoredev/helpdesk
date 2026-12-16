import { describe, expect, it } from "vitest";

import { isAuthorizedJob } from "./job-auth";

const SECRET = "0123456789abcdef0123456789abcdef";

describe("isAuthorizedJob", () => {
  it("accepts the secret as a bearer token", () => {
    expect(isAuthorizedJob(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it("rejects a wrong secret, including one of another length", () => {
    expect(isAuthorizedJob("Bearer nope", SECRET)).toBe(false);
    expect(isAuthorizedJob(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isAuthorizedJob(`Bearer ${SECRET.slice(1)}`, SECRET)).toBe(false);
  });

  it("rejects a missing or malformed header", () => {
    expect(isAuthorizedJob(null, SECRET)).toBe(false);
    expect(isAuthorizedJob("", SECRET)).toBe(false);
    expect(isAuthorizedJob(SECRET, SECRET)).toBe(false);
    expect(isAuthorizedJob(`Basic ${SECRET}`, SECRET)).toBe(false);
    expect(isAuthorizedJob(`bearer ${SECRET}`, SECRET)).toBe(false);
  });

  it("rejects everything while no secret is configured", () => {
    expect(isAuthorizedJob("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedJob("Bearer anything", undefined)).toBe(false);
    expect(isAuthorizedJob("Bearer ", "")).toBe(false);
  });
});
