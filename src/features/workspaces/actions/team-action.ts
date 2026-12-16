"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { reportError } from "~/lib/error-reporter";
import { memberAction } from "~/server/actions/client";

import {
  changeMemberRoleSchema,
  invitationIdSchema,
  inviteMemberSchema,
  removeMemberSchema,
} from "../schemas";
import {
  changeMemberRole,
  inviteMember,
  removeMember,
  revokeInvitation,
} from "../server/workspace-service";

export const inviteMemberAction = memberAction
  .metadata({ actionName: "inviteMemberAction" })
  .inputSchema(inviteMemberSchema)
  .action(async ({ parsedInput, ctx }) => {
    await inviteMember(ctx.claims, parsedInput);
    // The mail is already in the outbox; this only sends it without waiting for
    // the next run of the scheduled job.
    after(() =>
      deliverDueEmails().catch((error) =>
        reportError(error, { scope: "email-delivery" })
      )
    );
    revalidatePath("/dashboard/team");
  });

export const revokeInvitationAction = memberAction
  .metadata({ actionName: "revokeInvitationAction" })
  .inputSchema(invitationIdSchema)
  .action(async ({ parsedInput, ctx }) => {
    await revokeInvitation(ctx.claims, parsedInput.invitationId);
    revalidatePath("/dashboard/team");
  });

export const changeMemberRoleAction = memberAction
  .metadata({ actionName: "changeMemberRoleAction" })
  .inputSchema(changeMemberRoleSchema)
  .action(async ({ parsedInput, ctx }) => {
    await changeMemberRole(ctx.claims, parsedInput);
    revalidatePath("/dashboard/team");
  });

export const removeMemberAction = memberAction
  .metadata({ actionName: "removeMemberAction" })
  .inputSchema(removeMemberSchema)
  .action(async ({ parsedInput, ctx }) => {
    await removeMember(ctx.claims, parsedInput.userId);
    revalidatePath("/dashboard/team");
  });
