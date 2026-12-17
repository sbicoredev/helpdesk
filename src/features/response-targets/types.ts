import type { TicketPriority } from "~/features/tickets/types";

/** Most urgent first, which is how the settings list them. */
export const PRIORITIES_BY_URGENCY = [
  "urgent",
  "high",
  "normal",
  "low",
] as const satisfies readonly TicketPriority[];

/** The range `response_targets_*_range` allows: one minute to 30 days. */
export const TARGET_MINUTES_MIN = 1;
export const TARGET_MINUTES_MAX = 43_200;

export type ResponseTarget = {
  priority: TicketPriority;
  firstResponseMinutes: number;
  resolutionMinutes: number;
};
