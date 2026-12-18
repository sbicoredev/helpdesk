import { z } from "zod";

import { TICKET_PRIORITIES } from "~/features/tickets/types";

import { TARGET_MINUTES_MAX, TARGET_MINUTES_MIN } from "./types";

// These mirror the columns' checks, which are what actually hold.
const minutesSchema = z
  .number({ error: "Enter a number of minutes" })
  .int("Use a whole number of minutes")
  .min(TARGET_MINUTES_MIN, `Use at least ${TARGET_MINUTES_MIN} minute`)
  .max(
    TARGET_MINUTES_MAX,
    `Use at most ${TARGET_MINUTES_MAX} minutes (30 days)`
  );

export const responseTargetSchema = z
  .object({
    priority: z.enum(TICKET_PRIORITIES),
    firstResponseMinutes: minutesSchema,
    resolutionMinutes: minutesSchema,
  })
  .refine(
    ({ firstResponseMinutes, resolutionMinutes }) =>
      firstResponseMinutes <= resolutionMinutes,
    {
      message: "The first reply cannot be due after the resolution",
      path: ["firstResponseMinutes"],
    }
  );

/** One target for each priority, no more and no fewer. */
export const updateResponseTargetsSchema = z.object({
  targets: z
    .array(responseTargetSchema)
    .refine(
      (targets) =>
        targets.length === TICKET_PRIORITIES.length &&
        new Set(targets.map((target) => target.priority)).size ===
          TICKET_PRIORITIES.length,
      "Give one target for each priority"
    ),
});
export type UpdateResponseTargetsInput = z.infer<
  typeof updateResponseTargetsSchema
>;
