"use server";

import { memberAction } from "~/server/actions/client";

import { attachmentIdSchema, uploadAttachmentSchema } from "../schemas";
import {
  discardAttachment,
  uploadAttachment,
} from "../server/attachment-service";

// Size and content are checked in the service, from the bytes.
export const uploadAttachmentAction = memberAction
  .metadata({ actionName: "uploadAttachmentAction" })
  .inputSchema(uploadAttachmentSchema)
  .action(({ parsedInput, ctx }) =>
    uploadAttachment(ctx.claims, parsedInput.ticketId, parsedInput.file)
  );

export const discardAttachmentAction = memberAction
  .metadata({ actionName: "discardAttachmentAction" })
  .inputSchema(attachmentIdSchema)
  .action(async ({ parsedInput, ctx }) => {
    await discardAttachment(ctx.claims, parsedInput);
  });
