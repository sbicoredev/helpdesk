"use server";

import { revalidatePath } from "next/cache";

import { memberAction } from "~/server/actions/client";

import { postMessageSchema } from "../schemas";
import { postMessage } from "../server/ticket-service";

export const postMessageAction = memberAction
  .metadata({ actionName: "postMessageAction" })
  .inputSchema(postMessageSchema)
  .action(async ({ parsedInput, ctx }) => {
    await postMessage(ctx.claims, parsedInput);
    // The list and the queue counts change with the ticket.
    revalidatePath("/dashboard", "layout");
  });
