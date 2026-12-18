"use server";

import { revalidatePath } from "next/cache";

import { memberAction } from "~/server/actions/client";

import { updateResponseTargetsSchema } from "../schemas";
import { saveResponseTargets } from "../server/response-targets-service";

export const updateResponseTargetsAction = memberAction
  .metadata({ actionName: "updateResponseTargetsAction" })
  .inputSchema(updateResponseTargetsSchema)
  .action(async ({ parsedInput, ctx }) => {
    await saveResponseTargets(ctx.claims, ctx.organizationId, parsedInput);
    revalidatePath("/dashboard/settings/workspace");
  });
