import { describe, expect, it } from "vitest";

import { ActionError } from "~/server/actions/action-error";

import { toResponseTargetError } from "./response-targets-error";

const pgError = (code: string, constraint?: string) =>
  Object.assign(new Error("database error"), { code, constraint });

/** What Drizzle throws: its own error with the driver's on `cause`. */
const wrapped = (cause: Error) =>
  Object.assign(new Error("Failed query: update response_targets"), { cause });

describe("toResponseTargetError", () => {
  it.each([
    ["42501", undefined, "role does not allow"],
    [
      "23514",
      "response_targets_first_before_resolution",
      "after the resolution",
    ],
    ["23514", "response_targets_first_response_range", "1 minute and 30 days"],
    ["23514", "response_targets_resolution_range", "1 minute and 30 days"],
  ] as const)("explains %s %s", (code, constraint, text) => {
    const result = toResponseTargetError(wrapped(pgError(code, constraint)));
    expect(result).toBeInstanceOf(ActionError);
    expect(result?.message).toContain(text);
  });

  it("leaves anything else to be reported", () => {
    expect(
      toResponseTargetError(wrapped(pgError("23514", "other_check")))
    ).toBeNull();
    expect(toResponseTargetError(wrapped(pgError("XX000")))).toBeNull();
    expect(toResponseTargetError(new Error("connection lost"))).toBeNull();
    expect(toResponseTargetError(null)).toBeNull();
  });
});
