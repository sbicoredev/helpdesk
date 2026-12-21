"use server";

import { after } from "next/server";

import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { reportError } from "~/lib/error-reporter";
import {
  ticketFileAction,
  ticketReplyAction,
  ticketSubmissionAction,
} from "~/server/actions/client";

import {
  attachFirstFilesSchema,
  discardCustomerAttachmentSchema,
  renewTicketLinkSchema,
  replyToTicketSchema,
  submitTicketSchema,
  uploadCustomerAttachmentSchema,
} from "../schemas";
import {
  attachFirstFiles,
  discardCustomerAttachment,
  uploadCustomerAttachment,
} from "../server/file-service";
import {
  renewTicketLink,
  replyToTicket,
  submitTicket,
} from "../server/portal-service";

export const submitTicketAction = ticketSubmissionAction
  .metadata({ actionName: "submitTicketAction" })
  .inputSchema(submitTicketSchema)
  .action(async ({ parsedInput }) => {
    // Nobody sees this field, so whoever filled it is a script. It is told the
    // request went through so it learns nothing, and nothing is stored.
    if (parsedInput.website) {
      return { uploadToken: null };
    }
    const uploadToken = await submitTicket(parsedInput);
    // The confirmation is already in the outbox; this only sends it without
    // waiting for the next run of the scheduled job.
    after(() =>
      deliverDueEmails().catch((error) =>
        reportError(error, { scope: "email-delivery" })
      )
    );
    // Handed to the form that filed the ticket, for the files it is about to
    // send; the database keeps only its hash.
    return { uploadToken };
  });

export const replyToTicketAction = ticketReplyAction
  .metadata({ actionName: "replyToTicketAction" })
  .inputSchema(replyToTicketSchema)
  .action(async ({ parsedInput }) => {
    await replyToTicket(parsedInput);
  });

// Limited like the ticket form (5 per IP per 10 minutes): each accepted request
// sends mail, so it has the same worth to an abuser.
export const renewTicketLinkAction = ticketSubmissionAction
  .metadata({ actionName: "renewTicketLinkAction" })
  .inputSchema(renewTicketLinkSchema)
  .action(async ({ parsedInput }) => {
    if (await renewTicketLink(parsedInput)) {
      after(() =>
        deliverDueEmails().catch((error) =>
          reportError(error, { scope: "email-delivery" })
        )
      );
    }
  });

// The three actions below take the ticket link's token, either a view link (a
// reply) or the upload link a new ticket was answered with. The database tells
// them apart, and a link that does not work answers the same for all of them.
export const uploadCustomerAttachmentAction = ticketFileAction
  .metadata({ actionName: "uploadCustomerAttachmentAction" })
  .inputSchema(uploadCustomerAttachmentSchema)
  .action(({ parsedInput }) => uploadCustomerAttachment(parsedInput));

export const discardCustomerAttachmentAction = ticketFileAction
  .metadata({ actionName: "discardCustomerAttachmentAction" })
  .inputSchema(discardCustomerAttachmentSchema)
  .action(async ({ parsedInput }) => {
    await discardCustomerAttachment(parsedInput);
  });

export const attachFirstFilesAction = ticketFileAction
  .metadata({ actionName: "attachFirstFilesAction" })
  .inputSchema(attachFirstFilesSchema)
  .action(async ({ parsedInput }) => {
    await attachFirstFiles(parsedInput);
  });
