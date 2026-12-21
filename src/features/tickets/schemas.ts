import { z } from "zod";

import { ATTACHMENTS_PER_MESSAGE } from "~/features/attachments/types";

import {
  MESSAGE_MAX_LENGTH,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "./types";

const NUL = "\0";

export const ticketIdSchema = z.uuid();

export const revokeTicketLinksSchema = z.object({ ticketId: ticketIdSchema });
export type RevokeTicketLinksInput = z.infer<typeof revokeTicketLinksSchema>;

// These mirror messages_body_length, which is what actually holds.
export const messageBodySchema = z
  .string()
  .trim()
  .min(1, "Write something first")
  .max(MESSAGE_MAX_LENGTH, `Use at most ${MESSAGE_MAX_LENGTH} characters`)
  .refine((body) => !body.includes(NUL), "Leave out null characters");

/** What the composer checks before it sends anything: its own three fields. */
export const composeMessageSchema = z.object({
  mode: z.enum(["reply", "note"]),
  body: messageBodySchema,
  status: z.enum(TICKET_STATUSES),
});
export type ComposerMode = z.infer<typeof composeMessageSchema>["mode"];

/**
 * A reply goes to the customer and may set the status the ticket is left in. A
 * private note does not touch the status, so naming one is a mistake.
 */
export const postMessageSchema = z
  .object({
    ticketId: ticketIdSchema,
    body: messageBodySchema,
    isInternal: z.boolean(),
    status: z.enum(TICKET_STATUSES).optional(),
    /** The caller's own pending uploads; the database checks each one. */
    attachmentIds: z.array(z.uuid()).max(ATTACHMENTS_PER_MESSAGE),
  })
  .refine((message) => !(message.isInternal && message.status), {
    message: "A private note does not change the status",
    path: ["status"],
  });
export type PostMessageInput = z.infer<typeof postMessageSchema>;

/**
 * Any of the three, alone or together. An `assigneeId` of null takes the ticket
 * off whoever has it; leaving it out keeps the assignee.
 */
export const updateTicketSchema = z
  .object({
    ticketId: ticketIdSchema,
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    assigneeId: z.uuid().nullable().optional(),
  })
  .refine(
    ({ status, priority, assigneeId }) =>
      status !== undefined ||
      priority !== undefined ||
      assigneeId !== undefined,
    "Nothing to change"
  );
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>;
