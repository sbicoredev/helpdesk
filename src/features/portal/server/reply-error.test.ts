import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { LINK_CLOSED_MESSAGE, toReplyError } from "./reply-error";

// Drizzle wraps the driver's error, so the database's fields sit on `cause`.
const pgError = (code: string, constraint?: string) =>
  new Error("Failed query", { cause: { code, constraint } });

describe("toReplyError", () => {
  it("tells the customer a link that no longer works is closed", () => {
    const error = toReplyError(pgError("P0002"));
    expect(error).toBeInstanceOf(ActionError);
    expect(error?.message).toBe(LINK_CLOSED_MESSAGE);
  });

  it("asks for a message of a length the database accepts", () => {
    const error = toReplyError(pgError("23514", "messages_body_length"));
    expect(error).toBeInstanceOf(ActionError);
    expect(error?.message).toBe("Write between 1 and 5000 characters.");
  });

  it("tells the customer when a file they attached is gone", () => {
    const error = toReplyError(pgError("P0002", "attachments_unavailable"));
    expect(error?.message).toBe(
      "One of the files is no longer available. Remove it and attach it again."
    );
  });

  it("names the limit of files on a message", () => {
    const error = toReplyError(pgError("54000", "messages_attachment_limit"));
    expect(error?.message).toBe("Attach at most 3 files to a message.");
  });

  it("leaves everything else to be reported as a bug", () => {
    expect(toReplyError(pgError("23514", "tickets_subject_plain"))).toBeNull();
    expect(toReplyError(pgError("57P01"))).toBeNull();
    expect(toReplyError(new Error("boom"))).toBeNull();
    expect(toReplyError("nope")).toBeNull();
  });
});
