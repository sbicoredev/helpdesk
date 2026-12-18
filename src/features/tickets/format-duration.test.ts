import { describe, expect, it } from "vitest";

import { formatDuration } from "./format-duration";

describe("formatDuration", () => {
  it.each([
    [0, "less than a minute"],
    [59, "less than a minute"],
    [-30, "less than a minute"],
    [60, "1 min"],
    [45 * 60, "45 min"],
    [60 * 60, "1 h"],
    [125 * 60, "2 h 5 min"],
    [24 * 3600, "1 d"],
    [28 * 3600, "1 d 4 h"],
    [7 * 24 * 3600, "7 d"],
    [(2 * 24 + 3) * 3600 + 59 * 60, "2 d 3 h"],
  ])("writes %i seconds as %s", (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it("ignores a fraction of a second", () => {
    expect(formatDuration(60.9)).toBe("1 min");
  });
});
