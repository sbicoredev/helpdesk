import { describe, expect, it } from "vitest";

import { MESSAGE_MAX_LENGTH } from "~/features/tickets/types";

import { SUBJECT_MAX_LENGTH, submitTicketSchema } from "./schemas";

const valid = {
  slug: "acme",
  name: "Pat Lee",
  email: "pat@example.com",
  subject: "Printer on fire",
  message: "It is smoking.",
  website: "",
};

const messageOf = (input: object) => {
  const result = submitTicketSchema.safeParse({ ...valid, ...input });
  return result.success ? null : result.error.issues[0]?.message;
};

describe("submitTicketSchema", () => {
  it("accepts a normal request", () => {
    expect(submitTicketSchema.safeParse(valid).success).toBe(true);
  });

  it("trims text and lower-cases the address", () => {
    const parsed = submitTicketSchema.parse({
      ...valid,
      name: "  Pat Lee ",
      email: "  Pat@Example.COM ",
      subject: " Hi ",
      message: "\n Hello \n",
    });
    expect(parsed).toMatchObject({
      name: "Pat Lee",
      email: "pat@example.com",
      subject: "Hi",
      message: "Hello",
    });
  });

  it("keeps line breaks inside a message", () => {
    const parsed = submitTicketSchema.parse({ ...valid, message: "a\n\nb" });
    expect(parsed.message).toBe("a\n\nb");
  });

  it("says what is wrong with each field", () => {
    expect(messageOf({ name: "   " })).toBe("Enter your name");
    expect(messageOf({ email: "nope" })).toBe("Enter a valid email address");
    expect(messageOf({ subject: "" })).toBe("Enter a subject");
    expect(messageOf({ message: " \n " })).toBe("Describe what you need");
  });

  it("refuses text longer than the database accepts", () => {
    expect(messageOf({ name: "n".repeat(101) })).toBe(
      "Use at most 100 characters"
    );
    expect(messageOf({ subject: "s".repeat(SUBJECT_MAX_LENGTH + 1) })).toBe(
      "Use at most 150 characters"
    );
    expect(messageOf({ message: "m".repeat(MESSAGE_MAX_LENGTH + 1) })).toBe(
      "Use at most 5000 characters"
    );
    expect(messageOf({ message: "m".repeat(MESSAGE_MAX_LENGTH) })).toBeNull();
  });

  it("refuses an address that is too long", () => {
    expect(messageOf({ email: `${"a".repeat(250)}@example.com` })).toBe(
      "That address is too long"
    );
  });

  it("refuses line breaks in a name, a subject and an address", () => {
    expect(messageOf({ name: "Pat\nLee" })).toBe(
      "Leave out control characters"
    );
    expect(messageOf({ subject: "One\nTwo" })).toBe(
      "Leave out control characters"
    );
    expect(messageOf({ email: "pat@example.com\nbcc: x@example.com" })).toBe(
      "Enter a valid email address"
    );
  });

  it("refuses a null character in a message, which the database cannot store", () => {
    expect(messageOf({ message: "a\0b" })).toBe("Leave out null characters");
  });
});
