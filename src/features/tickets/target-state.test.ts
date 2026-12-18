import { describe, expect, it } from "vitest";

import type { TicketClocks } from "./target-state";
import {
  describeTargetState,
  firstReplyState,
  resolutionState,
} from "./target-state";

const at = (hours: number) =>
  new Date(Date.UTC(2026, 0, 5, 9, 0, 0) + hours * 3_600_000);
const HOUR = 3600;

/** Filed at hour 0; first reply due at hour 8, resolution at hour 72. */
const ticket = (changes: Partial<TicketClocks> = {}): TicketClocks => ({
  status: "open",
  firstResponseDueAt: at(8),
  firstRespondedAt: null,
  resolutionDueAt: at(72),
  resolvedAt: null,
  pausedSince: null,
  ...changes,
});

describe("firstReplyState", () => {
  it("counts down while nobody has replied", () => {
    expect(firstReplyState(ticket(), at(6))).toEqual({
      kind: "remaining",
      seconds: 2 * HOUR,
    });
  });

  it("is missed from the moment it is due, by how long it has waited", () => {
    expect(firstReplyState(ticket(), at(8))).toEqual({
      kind: "remaining",
      seconds: 0,
    });
    expect(firstReplyState(ticket(), at(11))).toEqual({
      kind: "missed",
      lateSeconds: 3 * HOUR,
    });
  });

  it("is met by a reply in time, however long ago it was", () => {
    expect(
      firstReplyState(ticket({ firstRespondedAt: at(3) }), at(500))
    ).toEqual({ kind: "met" });
    expect(
      firstReplyState(ticket({ firstRespondedAt: at(8) }), at(500))
    ).toEqual({ kind: "met" });
  });

  it("is missed by a reply that came late, and stays missed", () => {
    expect(
      firstReplyState(ticket({ firstRespondedAt: at(10) }), at(500))
    ).toEqual({ kind: "missed", lateSeconds: 2 * HOUR });
  });

  it("counts a resolution without a reply as the answer", () => {
    const resolved = {
      status: "resolved",
      resolvedAt: at(5),
      pausedSince: at(5),
    } as const;
    expect(firstReplyState(ticket(resolved), at(500))).toEqual({ kind: "met" });
    expect(
      firstReplyState(ticket({ ...resolved, resolvedAt: at(9) }), at(500))
    ).toEqual({ kind: "missed", lateSeconds: HOUR });
  });

  it("prefers the reply to the resolution", () => {
    expect(
      firstReplyState(
        ticket({
          status: "resolved",
          firstRespondedAt: at(2),
          resolvedAt: at(20),
          pausedSince: at(20),
        }),
        at(500)
      )
    ).toEqual({ kind: "met" });
  });
});

describe("resolutionState", () => {
  it("counts down while the ticket is open", () => {
    expect(resolutionState(ticket(), at(24))).toEqual({
      kind: "remaining",
      seconds: 48 * HOUR,
    });
  });

  it("is missed once an open ticket is past due", () => {
    expect(resolutionState(ticket(), at(80))).toEqual({
      kind: "missed",
      lateSeconds: 8 * HOUR,
    });
  });

  it("stops while the ticket waits for the customer", () => {
    const waiting = ticket({ status: "pending", pausedSince: at(30) });
    expect(resolutionState(waiting, at(30))).toEqual({
      kind: "paused",
      seconds: 42 * HOUR,
    });
    expect(resolutionState(waiting, at(1000))).toEqual({
      kind: "paused",
      seconds: 42 * HOUR,
    });
  });

  it("is missed when the ticket was already late as it began to wait", () => {
    expect(
      resolutionState(
        ticket({ status: "pending", pausedSince: at(75) }),
        at(76)
      )
    ).toEqual({ kind: "missed", lateSeconds: 3 * HOUR });
  });

  it("is met when resolved in time and missed when resolved late", () => {
    const resolved = (pausedAt: number) =>
      ticket({
        status: "resolved",
        resolvedAt: at(pausedAt),
        pausedSince: at(pausedAt),
      });
    expect(resolutionState(resolved(40), at(1000))).toEqual({ kind: "met" });
    expect(resolutionState(resolved(72), at(1000))).toEqual({ kind: "met" });
    expect(resolutionState(resolved(73), at(1000))).toEqual({
      kind: "missed",
      lateSeconds: HOUR,
    });
  });

  it("judges a ticket resolved from waiting at the moment it began to wait", () => {
    expect(
      resolutionState(
        ticket({
          status: "resolved",
          resolvedAt: at(200),
          pausedSince: at(30),
        }),
        at(1000)
      )
    ).toEqual({ kind: "met" });
  });
});

describe("describeTargetState", () => {
  const duration = (seconds: number) => `${seconds}s`;

  it.each([
    [{ kind: "remaining", seconds: 90 }, "90s left"],
    [{ kind: "paused", seconds: 30 }, "Paused, 30s left"],
    [{ kind: "met" }, "Met"],
    [{ kind: "missed", lateSeconds: 5 }, "Missed by 5s"],
  ] as const)("writes %j as %s", (state, text) => {
    expect(describeTargetState(state, duration)).toBe(text);
  });
});
