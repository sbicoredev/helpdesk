import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { isNoSuchLink, toRenewLinkError } from "./renew-link-error";

// Drizzle wraps the driver's error, so the database's fields sit on `cause`.
const pgError = (code: string, constraint?: string) =>
  new Error("Failed query", { cause: { code, constraint } });

describe("isNoSuchLink", () => {
  it("recognises the answer for a link that works or does not exist", () => {
    expect(isNoSuchLink(pgError("P0002"))).toBe(true);
  });

  it("does not take anything else for it", () => {
    expect(isNoSuchLink(pgError("54000", "ticket_link_renewal_limit"))).toBe(
      false
    );
    expect(isNoSuchLink(new Error("boom"))).toBe(false);
  });
});

describe("toRenewLinkError", () => {
  it("asks the customer to wait when the hourly limit is reached", () => {
    const error = toRenewLinkError(
      pgError("54000", "ticket_link_renewal_limit")
    );
    expect(error).toBeInstanceOf(ActionError);
    expect(error?.message).toContain("try again in an hour");
  });

  it("leaves everything else to be reported as a bug", () => {
    expect(
      toRenewLinkError(pgError("54000", "tickets_recipient_limit"))
    ).toBeNull();
    expect(toRenewLinkError(pgError("P0002"))).toBeNull();
    expect(toRenewLinkError(new Error("boom"))).toBeNull();
  });
});
