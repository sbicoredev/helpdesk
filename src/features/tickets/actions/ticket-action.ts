"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { reportError } from "~/lib/error-reporter";
import { memberAction } from "~/server/actions/client";

import {
  postMessageSchema,
  revokeTicketLinksSchema,
  updateTicketSchema,
} from "../schemas";
import {
  postMessage,
  revokeTicketLinks,
  updateTicket,
} from "../server/ticket-service";

export const postMessageAction = memberAction
  .metadata({ actionName: "postMessageAction" })
  .inputSchema(postMessageSchema)
  .action(async ({ parsedInput, ctx }) => {
    await postMessage(ctx.claims, parsedInput);
    // The list and the queue counts change with the ticket.
    revalidatePath("/dashboard", "layout");
    if (!parsedInput.isInternal) {
      // The reply's mail is already in the outbox; this only sends it without
      // waiting for the next run of the scheduled job.
      after(() =>
        deliverDueEmails().catch((error) =>
          reportError(error, { scope: "email-delivery" })
        )
      );
    }
  });

export const updateTicketAction = memberAction
  .metadata({ actionName: "updateTicketAction" })
  .inputSchema(updateTicketSchema)
  .action(async ({ parsedInput, ctx }) => {
    await updateTicket(ctx.claims, ctx.organizationId, parsedInput);
    revalidatePath("/dashboard", "layout");
  });

export const revokeTicketLinksAction = memberAction
  .metadata({ actionName: "revokeTicketLinksAction" })
  .inputSchema(revokeTicketLinksSchema)
  .action(async ({ parsedInput, ctx }) => {
    await revokeTicketLinks(ctx.claims, parsedInput);
  });
