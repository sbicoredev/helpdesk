import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { toSubmitTicketError } from "./submit-ticket-error";

// Drizzle wraps the driver's error, so the database's fields sit on `cause`.
const pgError = (code: string, constraint?: string) =>
  new Error("Failed query", { cause: { code, constraint } });

describe("toSubmitTicketError", () => {
  it("says an unknown company has no page", () => {
    const error = toSubmitTicketError(pgError("P0002"));
    expect(error).toBeInstanceOf(ActionError);
    expect(error?.message).toBe("This support page does not exist.");
  });

  it("asks for patience when an address has had too many confirmations", () => {
    const error = toSubmitTicketError(
      pgError("54000", "tickets_recipient_limit")
    );
    expect(error).toBeInstanceOf(ActionError);
    expect(error?.message).toContain("try again in an hour");
  });

  it("turns a refused value into a message that does not name the constraint", () => {
    const error = toSubmitTicketError(
      pgError("23514", "tickets_subject_plain")
    );
    expect(error?.message).toBe("Check what you entered and try again.");
    expect(
      toSubmitTicketError(pgError("23514", "messages_body_length"))
    ).toBeInstanceOf(ActionError);
  });

  it("leaves everything else to be reported as a bug", () => {
    expect(
      toSubmitTicketError(pgError("23514", "organizations_slug"))
    ).toBeNull();
    expect(toSubmitTicketError(pgError("57P01"))).toBeNull();
    expect(toSubmitTicketError(new Error("connection reset"))).toBeNull();
    expect(toSubmitTicketError("nope")).toBeNull();
  });
});
