"use server";

import { redirect } from "next/navigation";

import { rateLimitedAuthenticatedAction } from "~/server/actions/client";

import { createWorkspaceSchema } from "../schemas";
import { createWorkspace } from "../server/workspace-service";

export const createWorkspaceAction = rateLimitedAuthenticatedAction
  .metadata({ actionName: "createWorkspaceAction" })
  .inputSchema(createWorkspaceSchema)
  .action(async ({ parsedInput, ctx }) => {
    await createWorkspace(ctx.claims, parsedInput);
    redirect("/dashboard");
  });
