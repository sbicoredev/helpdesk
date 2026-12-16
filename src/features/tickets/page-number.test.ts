import { describe, expect, it } from "vitest";

import { parsePageNumber } from "./page-number";

describe("parsePageNumber", () => {
  it("reads a plain page number", () => {
    expect(parsePageNumber("1")).toBe(1);
    expect(parsePageNumber("37")).toBe(37);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["zero", "0"],
    ["negative", "-3"],
    ["a fraction", "2.5"],
    ["text", "abc"],
    ["padded with zeros", "007"],
    ["with a sign", "+2"],
    ["repeated", ["2", "3"]],
  ])("falls back to the first page for %s", (_name, value) => {
    expect(parsePageNumber(value)).toBe(1);
  });

  it("caps an absurd page", () => {
    expect(parsePageNumber("99999")).toBe(10_000);
  });
});
