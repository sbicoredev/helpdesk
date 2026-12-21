import { describe, expect, it } from "vitest";

import { postMessageSchema, updateTicketSchema } from "./schemas";
import { MESSAGE_MAX_LENGTH } from "./types";

const valid = {
  ticketId: "7f9c24e8-3b1a-4f1e-9d6a-2c8b5e1f0a42",
  body: "We are looking at it.",
  isInternal: false,
  attachmentIds: [],
};

const parse = (input: object) =>
  postMessageSchema.safeParse({ ...valid, ...input });

const messageOf = (input: object) => {
  const result = parse(input);
  return result.success ? null : result.error.issues[0]?.message;
};

describe("postMessageSchema", () => {
  it("accepts a reply with no status, and a reply with one", () => {
    expect(parse({}).success).toBe(true);
    expect(parse({ status: "resolved" }).success).toBe(true);
  });

  it("accepts a private note with no status", () => {
    expect(parse({ isInternal: true }).success).toBe(true);
  });

  it("refuses a private note that names a status", () => {
    expect(messageOf({ isInternal: true, status: "resolved" })).toBe(
      "A private note does not change the status"
    );
  });

  it("refuses a status that does not exist", () => {
    expect(parse({ status: "closed" }).success).toBe(false);
  });

  it("trims the text and refuses an empty one", () => {
    const parsed = parse({ body: "  hello \n" });
    expect(parsed.success && parsed.data.body).toBe("hello");
    expect(messageOf({ body: " \n\t " })).toBe("Write something first");
  });

  it("refuses a text over the limit and takes one at it", () => {
    expect(messageOf({ body: "m".repeat(MESSAGE_MAX_LENGTH + 1) })).toBe(
      `Use at most ${MESSAGE_MAX_LENGTH} characters`
    );
    expect(parse({ body: "m".repeat(MESSAGE_MAX_LENGTH) }).success).toBe(true);
  });

  it("keeps line breaks inside the text", () => {
    const parsed = parse({ body: "one\n\ntwo" });
    expect(parsed.success && parsed.data.body).toBe("one\n\ntwo");
  });

  it("takes up to three files and refuses more", () => {
    const ids = [
      "a8000000-0000-4000-8000-000000000001",
      "a8000000-0000-4000-8000-000000000002",
      "a8000000-0000-4000-8000-000000000003",
    ];
    expect(parse({ attachmentIds: ids }).success).toBe(true);
    expect(
      parse({
        attachmentIds: [...ids, "a8000000-0000-4000-8000-000000000004"],
      }).success
    ).toBe(false);
  });

  it("refuses a file id that is not a uuid", () => {
    expect(parse({ attachmentIds: ["../secret"] }).success).toBe(false);
  });

  it("refuses a null character, which the database cannot store", () => {
    expect(messageOf({ body: "a\0b" })).toBe("Leave out null characters");
  });

  it("refuses a ticket id that is not a UUID", () => {
    expect(parse({ ticketId: "123" }).success).toBe(false);
  });
});

describe("updateTicketSchema", () => {
  const { ticketId } = valid;
  const assigneeId = "3d2f8a6c-91b4-4c7e-8a15-6e0b7d94c2f1";

  it("accepts any one field alone", () => {
    expect(
      updateTicketSchema.safeParse({ ticketId, status: "open" }).success
    ).toBe(true);
    expect(
      updateTicketSchema.safeParse({ ticketId, priority: "urgent" }).success
    ).toBe(true);
    expect(updateTicketSchema.safeParse({ ticketId, assigneeId }).success).toBe(
      true
    );
  });

  it("accepts a null assignee, which takes the ticket off whoever has it", () => {
    const result = updateTicketSchema.safeParse({ ticketId, assigneeId: null });
    expect(result.success).toBe(true);
    expect(result.data?.assigneeId).toBeNull();
  });

  it("refuses a change that changes nothing", () => {
    const result = updateTicketSchema.safeParse({ ticketId });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Nothing to change");
  });

  it("refuses a status or priority that does not exist", () => {
    expect(
      updateTicketSchema.safeParse({ ticketId, status: "closed" }).success
    ).toBe(false);
    expect(
      updateTicketSchema.safeParse({ ticketId, priority: "critical" }).success
    ).toBe(false);
  });

  it("refuses ids that are not uuids", () => {
    expect(
      updateTicketSchema.safeParse({ ticketId: "7", status: "open" }).success
    ).toBe(false);
    expect(
      updateTicketSchema.safeParse({ ticketId, assigneeId: "someone" }).success
    ).toBe(false);
  });
});
