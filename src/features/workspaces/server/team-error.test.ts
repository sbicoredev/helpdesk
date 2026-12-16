import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { toTeamError } from "./team-error";

const pgError = (code: string, constraint?: string) =>
  Object.assign(new Error("database error"), { code, constraint });

/** What Drizzle throws: its own error with the driver's on `cause`. */
const wrapped = (cause: Error) =>
  Object.assign(new Error("Failed query: select private.invite_member"), {
    cause,
  });

describe("toTeamError", () => {
  it.each([
    ["invite", "42501", undefined, "role does not allow"],
    ["revoke", "42501", undefined, "role does not allow"],
    ["accept", "42501", undefined, "verified email"],
    ["invite", "23505", "memberships_pkey", "already in your workspace"],
    ["accept", "23505", "memberships_pkey", "already belong"],
    ["invite", "23505", "invitations_open_email_idx", "already been invited"],
    ["invite", "23514", "invitations_email_format", "valid email"],
    ["invite", "54000", "invitations_open_limit", "Too many invitations"],
    ["invite", "54000", "invitations_recipient_limit", "right now"],
    ["revoke", "P0002", undefined, "no longer available"],
    ["accept", "P0002", undefined, "no longer available"],
    ["changeRole", "42501", undefined, "Only the owner"],
    ["remove", "42501", undefined, "removing that member"],
    ["remove", "23001", undefined, "cannot be removed"],
    ["changeRole", "P0002", undefined, "member is no longer"],
    ["remove", "P0002", undefined, "member is no longer"],
  ] as const)("explains %s: %s %s", (operation, code, constraint, text) => {
    const result = toTeamError(wrapped(pgError(code, constraint)), operation);
    expect(result).toBeInstanceOf(ActionError);
    expect(result?.message).toContain(text);
  });

  it("does not say why an address cannot be invited", () => {
    expect(
      toTeamError(pgError("54000", "invitations_recipient_limit"), "invite")
        ?.message
    ).toBe(
      "An invitation cannot be sent to that address right now. Try again tomorrow."
    );
  });

  it.each([
    ["another unique constraint", pgError("23505", "profiles_pkey")],
    ["another check constraint", pgError("23514", "invitations_role_check")],
    ["a limit it does not know", pgError("54000", "something_else")],
    ["a role the schema would have refused", pgError("22023")],
    ["a connection failure", pgError("08006")],
    ["a plain error", new Error("boom")],
  ])("leaves %s to be reported", (_label, error) => {
    expect(toTeamError(error, "invite")).toBeNull();
  });
});
