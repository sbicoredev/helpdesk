"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AUTH_ROUTES } from "~/constants/auth";
import { ActionError } from "~/server/actions/action-error";
import {
  memberAction,
  rateLimitedAuthenticatedAction,
} from "~/server/actions/client";

import {
  createWorkspaceSchema,
  deleteWorkspaceSchema,
  invitationIdSchema,
  updateAllowedOriginsSchema,
} from "../schemas";
import {
  acceptInvitation,
  createWorkspace,
  deleteWorkspace,
  saveAllowedOrigins,
} from "../server/workspace-service";

export const createWorkspaceAction = rateLimitedAuthenticatedAction
  .metadata({ actionName: "createWorkspaceAction" })
  .inputSchema(createWorkspaceSchema)
  .action(async ({ parsedInput, ctx }) => {
    await createWorkspace(ctx.claims, parsedInput);
    redirect("/dashboard");
  });

export const acceptInvitationAction = rateLimitedAuthenticatedAction
  .metadata({ actionName: "acceptInvitationAction" })
  .inputSchema(invitationIdSchema)
  .action(async ({ parsedInput, ctx }) => {
    await acceptInvitation(ctx.claims, parsedInput.invitationId);
    redirect("/dashboard");
  });

export const deleteWorkspaceAction = memberAction
  .metadata({ actionName: "deleteWorkspaceAction" })
  .inputSchema(deleteWorkspaceSchema)
  .action(async ({ parsedInput, ctx }) => {
    if (ctx.role !== "owner") {
      throw new ActionError("Only the owner can delete the workspace.");
    }
    await deleteWorkspace(
      ctx.claims,
      ctx.organizationName,
      parsedInput.confirmName
    );
    revalidatePath("/dashboard", "layout");
    redirect(AUTH_ROUTES.onboarding);
  });

export const updateAllowedOriginsAction = memberAction
  .metadata({ actionName: "updateAllowedOriginsAction" })
  .inputSchema(updateAllowedOriginsSchema)
  .action(async ({ parsedInput, ctx }) => {
    await saveAllowedOrigins(ctx.claims, ctx.organizationId, parsedInput.sites);
    revalidatePath("/dashboard/settings/workspace");
  });
