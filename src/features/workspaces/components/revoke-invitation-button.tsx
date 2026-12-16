"use client";

import { Button } from "~/components/ui/button";
import { toast } from "~/components/ui/toast";

import { useRevokeInvitation } from "../hooks/use-revoke-invitation";

export const RevokeInvitationButton = ({
  invitationId,
  email,
}: {
  invitationId: string;
  email: string;
}) => {
  const { mutateAsync, isPending } = useRevokeInvitation();

  const revoke = async () => {
    const { serverError } = await mutateAsync({ invitationId });
    toast.add(
      serverError
        ? { type: "error", description: serverError }
        : { type: "success", description: `Invitation to ${email} revoked.` }
    );
  };

  return (
    <Button
      aria-label={`Revoke the invitation to ${email}`}
      disabled={isPending}
      onClick={revoke}
      size="sm"
      variant="ghost"
    >
      Revoke
    </Button>
  );
};
