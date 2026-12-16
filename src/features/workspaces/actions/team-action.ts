"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { deliverDueEmails } from "~/features/email/server/deliver-due-emails";
import { reportError } from "~/lib/error-reporter";
import { memberAction } from "~/server/actions/client";

import { invitationIdSchema, inviteMemberSchema } from "../schemas";
import { inviteMember, revokeInvitation } from "../server/workspace-service";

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
