import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { toCreateWorkspaceError } from "./create-workspace-error";

const pgError = (code: string, constraint?: string) =>
  Object.assign(new Error("database error"), { code, constraint });

/** What Drizzle throws: its own error with the driver's on `cause`. */
const wrapped = (cause: Error) =>
  Object.assign(new Error("Failed query: select private.create_workspace"), {
    cause,
  });

describe("toCreateWorkspaceError", () => {
  it.each([
    ["23505", "organizations_slug_unique", "already taken"],
    ["23505", "memberships_pkey", "already belong"],
    ["42501", undefined, "verified email"],
    ["54000", "workspaces_creation_limit", "try again tomorrow"],
    ["23514", "organizations_name_plain", "Check the company name"],
    ["23514", "organizations_slug_format", "Check the company name"],
  ])("explains %s %s", (code, constraint, text) => {
    const result = toCreateWorkspaceError(wrapped(pgError(code, constraint)));
    expect(result).toBeInstanceOf(ActionError);
    expect(result?.message).toContain(text);
  });

  it("also reads an unwrapped driver error", () => {
    expect(
      toCreateWorkspaceError(pgError("23505", "organizations_slug_unique"))
    ).toBeInstanceOf(ActionError);
  });

  it.each([
    ["another unique constraint", pgError("23505", "profiles_pkey")],
    ["another check constraint", pgError("23514", "profiles_name_length")],
    ["a connection failure", pgError("08006")],
    ["a plain error", new Error("boom")],
  ])("leaves %s to be reported", (_label, error) => {
    expect(toCreateWorkspaceError(wrapped(error as Error))).toBeNull();
  });

  it.each([null, undefined, "text", 42])("ignores %j", (value) => {
    expect(toCreateWorkspaceError(value)).toBeNull();
  });
});
