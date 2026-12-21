import { describe, expect, it } from "vitest";

import { parseSearchQuery, SEARCH_MAX_LENGTH } from "./search-query";

describe("parseSearchQuery", () => {
  it("keeps what was typed", () => {
    expect(parseSearchQuery("refund")).toBe("refund");
    expect(parseSearchQuery('"late delivery" -spam')).toBe(
      '"late delivery" -spam'
    );
  });

  it("trims the ends and joins runs of white space", () => {
    expect(parseSearchQuery("  broken   login \n page ")).toBe(
      "broken login page"
    );
  });

  it("turns control characters, NUL included, into spaces", () => {
    expect(parseSearchQuery("a\0b\u0007c")).toBe("a b c");
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["blank", " \t\n "],
    ["only control characters", "\0\0"],
    ["repeated", ["a", "b"]],
  ])("is nothing for a value that is %s", (_name, value) => {
    expect(parseSearchQuery(value)).toBeUndefined();
  });

  it("cuts a long query to the limit without leaving a trailing space", () => {
    const query = parseSearchQuery(`${"a".repeat(SEARCH_MAX_LENGTH - 1)} bcd`);
    expect(query).toBe("a".repeat(SEARCH_MAX_LENGTH - 1));
  });
});
