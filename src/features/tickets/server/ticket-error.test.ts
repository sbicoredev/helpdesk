import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { toTicketError } from "./ticket-error";

const pgError = (code: string, constraint?: string) =>
  Object.assign(new Error("database error"), { code, constraint });

/** What Drizzle throws: its own error with the driver's on `cause`. */
const wrapped = (cause: Error) =>
  Object.assign(new Error("Failed query: select private.post_message"), {
    cause,
  });

describe("toTicketError", () => {
  it.each([
    ["42501", undefined, "role does not allow"],
    ["P0002", undefined, "no longer exists"],
    ["23514", "messages_body_length", "between 1 and 5000"],
    ["23514", "tickets_assignee_member", "not in your workspace"],
    ["P0002", "attachments_unavailable", "no longer available"],
    ["54000", "messages_attachment_limit", "at most 3 files"],
  ] as const)("explains %s %s", (code, constraint, text) => {
    const result = toTicketError(wrapped(pgError(code, constraint)));
    expect(result).toBeInstanceOf(ActionError);
    expect(result?.message).toContain(text);
  });

  it("leaves anything else to be reported", () => {
    expect(toTicketError(wrapped(pgError("23514", "other_check")))).toBeNull();
    expect(toTicketError(wrapped(pgError("XX000")))).toBeNull();
    expect(toTicketError(new Error("connection lost"))).toBeNull();
    expect(toTicketError(null)).toBeNull();
  });
});
