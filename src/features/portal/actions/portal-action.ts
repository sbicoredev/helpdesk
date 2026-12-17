"use server";

import { after } from "next/server";

import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { reportError } from "~/lib/error-reporter";
import {
  ticketReplyAction,
  ticketSubmissionAction,
} from "~/server/actions/client";

import {
  renewTicketLinkSchema,
  replyToTicketSchema,
  submitTicketSchema,
} from "../schemas";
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
      return;
    }
    await submitTicket(parsedInput);
    // The confirmation is already in the outbox; this only sends it without
    // waiting for the next run of the scheduled job.
    after(() =>
      deliverDueEmails().catch((error) =>
        reportError(error, { scope: "email-delivery" })
      )
    );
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
