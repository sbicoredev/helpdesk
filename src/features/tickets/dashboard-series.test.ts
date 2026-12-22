import { describe, expect, it } from "vitest";

import {
  dailyTicketCounts,
  priorityCounts,
  workloadCounts,
} from "./dashboard-series";

describe("dailyTicketCounts", () => {
  it("lists every UTC day up to today, filling quiet ones with zero", () => {
    const series = dailyTicketCounts(
      [{ day: "2026-12-31", count: 2 }],
      [{ day: "2027-01-01", count: 1 }],
      3,
      new Date("2027-01-01T00:30:00Z")
    );

    expect(series).toEqual([
      { day: "2026-12-30", filed: 0, resolved: 0 },
      { day: "2026-12-31", filed: 2, resolved: 0 },
      { day: "2027-01-01", filed: 0, resolved: 1 },
    ]);
  });
});

describe("priorityCounts", () => {
  it("keeps all four priorities in order", () => {
    expect(priorityCounts([{ priority: "high", count: 3 }])).toEqual([
      { priority: "low", count: 0 },
      { priority: "normal", count: 0 },
      { priority: "high", count: 3 },
      { priority: "urgent", count: 0 },
    ]);
  });
});

describe("workloadCounts", () => {
  it("includes idle members and ends with the unassigned tickets", () => {
    const workload = workloadCounts(
      [
        { userId: "a", name: "Alex" },
        { userId: "d", name: "Dana" },
      ],
      [
        { assigneeId: "a", count: 2 },
        { assigneeId: null, count: 4 },
      ]
    );

    expect(workload.map(({ name, count }) => [name, count])).toEqual([
      ["Alex", 2],
      ["Dana", 0],
      ["Unassigned", 4],
    ]);
  });
});
