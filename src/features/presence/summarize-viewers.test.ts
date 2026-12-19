import { describe, expect, it } from "vitest";

import { summarizeViewers } from "./summarize-viewers";

const viewer = (name: string, isReplying: boolean) => ({
  userId: crypto.randomUUID(),
  name,
  isReplying,
});

describe("summarizeViewers", () => {
  it("says nothing when nobody else is on the ticket", () => {
    expect(summarizeViewers([])).toEqual({ replying: null, viewing: null });
  });

  it("names one colleague who is replying", () => {
    expect(summarizeViewers([viewer("Bob", true)])).toEqual({
      replying: "Bob is replying",
      viewing: null,
    });
  });

  it("names one colleague who is only reading", () => {
    expect(summarizeViewers([viewer("Fay", false)])).toEqual({
      replying: null,
      viewing: "Fay is also viewing this ticket",
    });
  });

  it("joins several names and keeps repliers apart from readers", () => {
    expect(
      summarizeViewers([
        viewer("Bob", true),
        viewer("Sam", false),
        viewer("Fay", true),
        viewer("Lee", false),
        viewer("Kim", false),
      ])
    ).toEqual({
      replying: "Bob and Fay are replying",
      viewing: "Sam, Lee, and Kim are also viewing this ticket",
    });
  });
});
