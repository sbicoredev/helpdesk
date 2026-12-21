import { z } from "zod";

export const attachmentIdSchema = z.uuid();

/**
 * One file per request, with the ticket it is for. A Server Action receives a
 * FormData, so its two fields are read here and checked like any other input.
 */
export const uploadAttachmentSchema = z
  .instanceof(FormData)
  .transform((form) => ({
    ticketId: form.get("ticketId"),
    file: form.get("file"),
  }))
  .pipe(z.object({ ticketId: z.uuid(), file: z.instanceof(File) }));
