import { describe, expect, it } from "vitest";

import { createWorkspaceSchema, suggestSlug } from "./schemas";

const parse = (name: string, slug = "acme") =>
  createWorkspaceSchema.safeParse({ name, slug });

describe("createWorkspaceSchema name", () => {
  it("trims the name", () => {
    expect(parse("  Acme Support  ").data?.name).toBe("Acme Support");
  });

  it.each([
    ["too short", "A"],
    ["too long", "x".repeat(61)],
    ["a scheme", "Visit https://evil.example"],
    ["a www address", "Visit www.acme"],
    ["a bare domain", "Acme.com"],
    ["a control character", "Acme\u0007Corp"],
  ])("rejects %s", (_label, name) => {
    expect(parse(name).success).toBe(false);
  });

  it("accepts names with punctuation and accents", () => {
    expect(parse("Café Müller & Sons, Ltd").success).toBe(true);
    expect(parse("Acme Inc. Support").success).toBe(true);
  });
});

describe("createWorkspaceSchema slug", () => {
  it.each(["acme", "acme-support", "a1b-2c3", "x".repeat(40)])(
    "accepts %s",
    (slug) => {
      expect(parse("Acme", slug).success).toBe(true);
    }
  );

  it.each([
    "ab",
    "x".repeat(41),
    "Acme",
    "-acme",
    "acme-",
    "ac--me",
    "ac me",
    "acme_support",
    "acme.support",
    "café",
  ])("rejects %s", (slug) => {
    expect(parse("Acme", slug).success).toBe(false);
  });
});

describe("suggestSlug", () => {
  it.each([
    ["Acme Support", "acme-support"],
    ["  Café Müller & Sons, Ltd  ", "cafe-muller-sons-ltd"],
    ["---Acme---", "acme"],
    ["日本語", ""],
  ])("turns %j into %j", (name, slug) => {
    expect(suggestSlug(name)).toBe(slug);
  });

  it("never ends in a hyphen after cutting to the maximum length", () => {
    const slug = suggestSlug(`${"a".repeat(39)} b`);
    expect(slug).toBe("a".repeat(39));
    expect(slug.length).toBeLessThanOrEqual(40);
  });

  it("produces something the schema accepts when long enough", () => {
    const slug = suggestSlug("Acme Support Desk");
    expect(parse("Acme", slug).success).toBe(true);
  });
});
