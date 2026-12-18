import type { TicketStatus } from "./types";

/**
 * Where one target stands. `remaining` and `paused` carry the time left;
 * `missed` carries how late it was (or is, while the clock still runs).
 */
export type TargetState =
  | { kind: "remaining"; seconds: number }
  | { kind: "paused"; seconds: number }
  | { kind: "met" }
  | { kind: "missed"; lateSeconds: number };

/** The columns of a ticket its two targets are read from. */
export type TicketClocks = {
  status: TicketStatus;
  firstResponseDueAt: Date;
  firstRespondedAt: Date | null;
  resolutionDueAt: Date;
  resolvedAt: Date | null;
  pausedSince: Date | null;
};

const secondsBetween = (later: Date, earlier: Date) =>
  Math.floor((later.getTime() - earlier.getTime()) / 1000);

/**
 * Missed when the first public reply, or failing that the resolution, or
 * failing both the present moment, is after the due time. A ticket resolved
 * without a reply counts as answered when it was resolved.
 */
export function firstReplyState(ticket: TicketClocks, now: Date): TargetState {
  const answeredAt = ticket.firstRespondedAt ?? ticket.resolvedAt;
  const at = answeredAt ?? now;
  if (at > ticket.firstResponseDueAt) {
    return {
      kind: "missed",
      lateSeconds: secondsBetween(at, ticket.firstResponseDueAt),
    };
  }
  if (answeredAt) {
    return { kind: "met" };
  }
  return {
    kind: "remaining",
    seconds: secondsBetween(ticket.firstResponseDueAt, now),
  };
}

/**
 * The clock stopped when the ticket left `open`, so a ticket that is waiting
 * or resolved is judged at that moment, and an open one at the present moment.
 */
export function resolutionState(ticket: TicketClocks, now: Date): TargetState {
  const at = ticket.pausedSince ?? now;
  if (at > ticket.resolutionDueAt) {
    return {
      kind: "missed",
      lateSeconds: secondsBetween(at, ticket.resolutionDueAt),
    };
  }
  if (ticket.status === "resolved") {
    return { kind: "met" };
  }
  if (ticket.pausedSince) {
    return {
      kind: "paused",
      seconds: secondsBetween(ticket.resolutionDueAt, ticket.pausedSince),
    };
  }
  return {
    kind: "remaining",
    seconds: secondsBetween(ticket.resolutionDueAt, now),
  };
}

/** The sentence a state is shown as. */
export function describeTargetState(
  state: TargetState,
  formatDuration: (seconds: number) => string
) {
  switch (state.kind) {
    case "remaining":
      return `${formatDuration(state.seconds)} left`;
    case "paused":
      return `Paused, ${formatDuration(state.seconds)} left`;
    case "met":
      return "Met";
    case "missed":
      return `Missed by ${formatDuration(state.lateSeconds)}`;
    default:
      return state satisfies never;
  }
}
