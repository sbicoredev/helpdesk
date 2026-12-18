import { describe, expect, it } from "vitest";

import { updateResponseTargetsSchema } from "./schemas";

const valid = [
  { priority: "urgent", firstResponseMinutes: 60, resolutionMinutes: 480 },
  { priority: "high", firstResponseMinutes: 240, resolutionMinutes: 1440 },
  { priority: "normal", firstResponseMinutes: 480, resolutionMinutes: 4320 },
  { priority: "low", firstResponseMinutes: 1440, resolutionMinutes: 10_080 },
];

const parse = (targets: unknown[]) =>
  updateResponseTargetsSchema.safeParse({ targets });

const changed = (index: number, change: Record<string, unknown>) =>
  valid.map((target, i) => (i === index ? { ...target, ...change } : target));

describe("updateResponseTargetsSchema", () => {
  it("accepts one target for each priority", () => {
    expect(parse(valid).success).toBe(true);
  });

  it("accepts equal first-reply and resolution targets, and the limits", () => {
    expect(
      parse(changed(0, { firstResponseMinutes: 1, resolutionMinutes: 1 }))
        .success
    ).toBe(true);
    expect(
      parse(
        changed(3, { firstResponseMinutes: 43_200, resolutionMinutes: 43_200 })
      ).success
    ).toBe(true);
  });

  it.each([
    ["zero minutes", { firstResponseMinutes: 0 }],
    ["a negative number", { firstResponseMinutes: -5 }],
    ["a fraction", { resolutionMinutes: 90.5 }],
    ["more than 30 days", { resolutionMinutes: 43_201 }],
    ["not a number", { firstResponseMinutes: Number.NaN }],
    ["a string", { resolutionMinutes: "480" }],
    ["a first reply after the resolution", { firstResponseMinutes: 500 }],
  ])("rejects %s", (_label, change) => {
    expect(parse(changed(0, change)).success).toBe(false);
  });

  it("puts the error of a late first reply on that field", () => {
    const result = parse(changed(0, { firstResponseMinutes: 500 }));
    expect(result.error?.issues[0]?.path).toEqual([
      "targets",
      0,
      "firstResponseMinutes",
    ]);
  });

  it.each([
    ["a missing priority", valid.slice(0, 3)],
    ["a repeated priority", [...valid.slice(0, 3), valid[0]]],
    ["an extra target", [...valid, valid[0]]],
    ["an unknown priority", changed(0, { priority: "critical" })],
    ["no targets", []],
  ])("rejects %s", (_label, targets) => {
    expect(parse(targets).success).toBe(false);
  });
});
