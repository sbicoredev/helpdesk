"use server";

import { revalidatePath } from "next/cache";

import { memberAction } from "~/server/actions/client";

import { postMessageSchema, updateTicketSchema } from "../schemas";
import { postMessage, updateTicket } from "../server/ticket-service";

export const postMessageAction = memberAction
  .metadata({ actionName: "postMessageAction" })
  .inputSchema(postMessageSchema)
  .action(async ({ parsedInput, ctx }) => {
    await postMessage(ctx.claims, parsedInput);
    // The list and the queue counts change with the ticket.
    revalidatePath("/dashboard", "layout");
  });

export const updateTicketAction = memberAction
  .metadata({ actionName: "updateTicketAction" })
  .inputSchema(updateTicketSchema)
  .action(async ({ parsedInput, ctx }) => {
    await updateTicket(ctx.claims, ctx.organizationId, parsedInput);
    revalidatePath("/dashboard", "layout");
  });
