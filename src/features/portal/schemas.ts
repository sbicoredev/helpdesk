import { z } from "zod";

import { ATTACHMENTS_PER_MESSAGE } from "~/features/attachments/types";
import { messageBodySchema } from "~/features/tickets/schemas";
import { MESSAGE_MAX_LENGTH } from "~/features/tickets/types";
import { emailValidator } from "~/lib/validators/common";

/** The ids of files this customer has stored; the database checks each one. */
const attachmentIdsSchema = z.array(z.uuid()).max(ATTACHMENTS_PER_MESSAGE);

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
  /** Whether files will follow, so an upload link is handed back. */
  withFiles: z.boolean(),
});
export type SubmitTicketInput = z.infer<typeof submitTicketSchema>;

/** What the form itself holds: `withFiles` follows from the files it queued. */
export const ticketFormSchema = submitTicketSchema.omit({ withFiles: true });

/**
 * A customer's reply to their ticket. The token is the one in the page address;
 * its shape is checked on the server, together with whether it still works.
 */
export const replyToTicketSchema = z.object({
  token: z.string().max(100),
  body: messageBodySchema,
  attachmentIds: attachmentIdsSchema,
});
export type ReplyToTicketInput = z.infer<typeof replyToTicketSchema>;

/** Asking for a new link: the old one is all that is needed, and all that is taken. */
export const renewTicketLinkSchema = z.object({ token: z.string().max(100) });
export type RenewTicketLinkInput = z.infer<typeof renewTicketLinkSchema>;

/**
 * One file for a ticket page, with the link it is for. A Server Action receives
 * a FormData, so its two fields are read here and checked like any other input.
 */
export const uploadCustomerAttachmentSchema = z
  .instanceof(FormData)
  .transform((form) => ({
    token: form.get("token"),
    file: form.get("file"),
  }))
  .pipe(z.object({ token: z.string().max(100), file: z.instanceof(File) }));

export const discardCustomerAttachmentSchema = z.object({
  token: z.string().max(100),
  attachmentId: z.uuid(),
});
export type DiscardCustomerAttachmentInput = z.infer<
  typeof discardCustomerAttachmentSchema
>;

/** The upload link a new ticket was answered with, and the files to put on it. */
export const attachFirstFilesSchema = z.object({
  token: z.string().max(100),
  attachmentIds: attachmentIdsSchema,
});
export type AttachFirstFilesInput = z.infer<typeof attachFirstFilesSchema>;
