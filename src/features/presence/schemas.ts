import { z } from "zod";

export const presenceTicketIdSchema = z.uuid();

export const presenceRequestSchema = z.object({ isReplying: z.boolean() });
export type PresenceRequest = z.infer<typeof presenceRequestSchema>;

/** What the route answers, and what the page checks before it trusts it. */
export const presenceResponseSchema = z.object({
  viewers: z.array(
    z.object({
      userId: z.uuid(),
      name: z.string(),
      isReplying: z.boolean(),
    })
  ),
  /** When the ticket last changed, as an ISO 8601 string. */
  updatedAt: z.iso.datetime(),
});
export type PresenceResponse = z.infer<typeof presenceResponseSchema>;
