import { afterEach, describe, expect, it, vi } from "vitest";

import {
  changeMemberRoleSchema,
  createWorkspaceSchema,
  invitationIdSchema,
  inviteMemberSchema,
  removeMemberSchema,
  suggestSlug,
  updateAllowedOriginsSchema,
} from "./schemas";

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

describe("inviteMemberSchema", () => {
  const parse = (email: string, role = "agent") =>
    inviteMemberSchema.safeParse({ email, role });

  it("trims the address and puts it in lower case", () => {
    expect(parse("  Erin@Example.Test ").data?.email).toBe("erin@example.test");
  });

  it.each(["", "erin", "erin@", "@example.test", "er in@example.test"])(
    "rejects %j as an address",
    (email) => {
      expect(parse(email).success).toBe(false);
    }
  );

  it.each(["admin", "agent"])("accepts the role %s", (role) => {
    expect(parse("erin@example.test", role).success).toBe(true);
  });

  it.each(["owner", "boss", ""])("rejects the role %j", (role) => {
    expect(parse("erin@example.test", role).success).toBe(false);
  });
});

describe("invitationIdSchema", () => {
  it("wants a uuid", () => {
    expect(invitationIdSchema.safeParse({ invitationId: "nope" }).success).toBe(
      false
    );
    expect(
      invitationIdSchema.safeParse({
        invitationId: "0b5f2d1c-6c44-4a3e-9d52-7a1d3c2b1a90",
      }).success
    ).toBe(true);
  });
});

describe("changeMemberRoleSchema", () => {
  const userId = "0b5f2d1c-6c44-4a3e-9d52-7a1d3c2b1a90";

  it.each(["admin", "agent"])("accepts the role %s", (role) => {
    expect(changeMemberRoleSchema.safeParse({ userId, role }).success).toBe(
      true
    );
  });

  it.each(["owner", "boss", ""])("rejects the role %j", (role) => {
    expect(changeMemberRoleSchema.safeParse({ userId, role }).success).toBe(
      false
    );
  });

  it("wants a uuid for the member", () => {
    expect(
      changeMemberRoleSchema.safeParse({ userId: "nope", role: "agent" })
        .success
    ).toBe(false);
  });
});

describe("removeMemberSchema", () => {
  it("wants a uuid", () => {
    expect(removeMemberSchema.safeParse({ userId: "nope" }).success).toBe(
      false
    );
    expect(
      removeMemberSchema.safeParse({
        userId: "0b5f2d1c-6c44-4a3e-9d52-7a1d3c2b1a90",
      }).success
    ).toBe(true);
  });
});

describe("updateAllowedOriginsSchema", () => {
  const parseSites = (text: string) =>
    updateAllowedOriginsSchema.safeParse({ sites: text });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads one origin per line, tidied and without repeats", () => {
    expect(
      parseSites(
        "  https://Example.com/ \r\n\nhttps://example.com\nhttps://a.test:8443\n"
      ).data?.sites
    ).toEqual(["https://example.com", "https://a.test:8443"]);
  });

  it("accepts an empty list", () => {
    expect(parseSites("").data?.sites).toEqual([]);
  });

  it("refuses more than five sites", () => {
    const six = [1, 2, 3, 4, 5, 6].map((n) => `https://s${n}.test`);
    expect(parseSites(six.join("\n")).success).toBe(false);
  });

  it("names the line it refuses", () => {
    expect(
      parseSites("https://a.test\nhttps://*.b.test").error?.issues[0]?.message
    ).toContain('"https://*.b.test"');
  });

  it("accepts localhost in development only", () => {
    expect(parseSites("http://localhost:5173").success).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(parseSites("http://localhost:5173").success).toBe(true);
  });
});
