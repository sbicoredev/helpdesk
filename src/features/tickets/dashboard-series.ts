import type { TicketPriority } from "./types";
import { TICKET_PRIORITIES } from "./types";

const DAY_MS = 86_400_000;

/** Midnight UTC of the first of the `days` days that end today. */
export const firstReportDay = (days: number, now: Date) =>
  new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      (days - 1) * DAY_MS
  );

type DayCount = { day: string; count: number };

/** One entry for every day, oldest first, with zero where nothing happened. */
export function dailyTicketCounts(
  filed: DayCount[],
  resolved: DayCount[],
  days: number,
  now: Date
) {
  const first = firstReportDay(days, now).getTime();
  const countOn = (rows: DayCount[], day: string) =>
    rows.find((row) => row.day === day)?.count ?? 0;
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(first + index * DAY_MS).toISOString().slice(0, 10);
    return {
      day,
      filed: countOn(filed, day),
      resolved: countOn(resolved, day),
    };
  });
}

/** All four priorities, lowest first, whether or not any ticket has them. */
export const priorityCounts = (
  rows: { priority: TicketPriority; count: number }[]
) =>
  TICKET_PRIORITIES.map((priority) => ({
    priority,
    count: rows.find((row) => row.priority === priority)?.count ?? 0,
  }));

/** Every member, those with nothing included, then the tickets nobody has. */
export function workloadCounts(
  members: { userId: string; name: string }[],
  rows: { assigneeId: string | null; count: number }[]
) {
  const countFor = (id: string | null) =>
    rows.find((row) => row.assigneeId === id)?.count ?? 0;
  return [
    ...members.map(({ userId, name }) => ({
      id: userId,
      name,
      count: countFor(userId),
    })),
    { id: "unassigned", name: "Unassigned", count: countFor(null) },
  ];
}
