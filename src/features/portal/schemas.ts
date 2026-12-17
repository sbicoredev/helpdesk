import { z } from "zod";

import { messageBodySchema } from "~/features/tickets/schemas";
import { MESSAGE_MAX_LENGTH } from "~/features/tickets/types";
import { emailValidator } from "~/lib/validators/common";

const CONTROL_PATTERN = /\p{Cc}/u;
const NUL = "\0";

export const NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;
export const SUBJECT_MAX_LENGTH = 150;

// These mirror the constraints on app.tickets and app.messages, which are what
// actually hold: a request that skips this form still cannot store more.
export const submitTicketSchema = z.object({
  slug: z.string().min(3).max(40),
  name: z
    .string()
    .trim()
    .min(1, "Enter your name")
    .max(NAME_MAX_LENGTH, `Use at most ${NAME_MAX_LENGTH} characters`)
    .refine(
      (name) => !CONTROL_PATTERN.test(name),
      "Leave out control characters"
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(EMAIL_MAX_LENGTH, "That address is too long")
    .pipe(emailValidator),
  subject: z
    .string()
    .trim()
    .min(1, "Enter a subject")
    .max(SUBJECT_MAX_LENGTH, `Use at most ${SUBJECT_MAX_LENGTH} characters`)
    .refine(
      (subject) => !CONTROL_PATTERN.test(subject),
      "Leave out control characters"
    ),
  message: z
    .string()
    .trim()
    .min(1, "Describe what you need")
    .max(MESSAGE_MAX_LENGTH, `Use at most ${MESSAGE_MAX_LENGTH} characters`)
    .refine((message) => !message.includes(NUL), "Leave out null characters"),
  /**
   * A trap. The form renders this field where a person cannot see or reach it;
   * a script that fills in every input will fill it too.
   */
  website: z.string().max(200),
});
export type SubmitTicketInput = z.infer<typeof submitTicketSchema>;

/**
 * A customer's reply to their ticket. The token is the one in the page address;
 * its shape is checked on the server, together with whether it still works.
 */
export const replyToTicketSchema = z.object({
  token: z.string().max(100),
  body: messageBodySchema,
});
export type ReplyToTicketInput = z.infer<typeof replyToTicketSchema>;

/** Asking for a new link: the old one is all that is needed, and all that is taken. */
export const renewTicketLinkSchema = z.object({ token: z.string().max(100) });
export type RenewTicketLinkInput = z.infer<typeof renewTicketLinkSchema>;
