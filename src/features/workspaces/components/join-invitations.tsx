"use client";

import { useState } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription } from "~/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { useAcceptInvitation } from "../hooks/use-accept-invitation";
import type { PendingInvitation } from "../types";
import { ROLE_LABELS } from "../types";

export const JoinInvitations = ({
  invitations,
}: {
  invitations: PendingInvitation[];
}) => {
  const { mutateAsync, isPending } = useAcceptInvitation();
  const [error, setError] = useState<string | undefined>();
  const [joining, setJoining] = useState<string | undefined>();

  const join = async (invitationId: string) => {
    setJoining(invitationId);
    const result = await mutateAsync({ invitationId });
    // Success redirects to the dashboard, so only a failure comes back here.
    setError(result?.serverError);
    setJoining(undefined);
  };

  return (
    <div className="w-full max-w-lg place-self-center p-4 pb-0">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">You have been invited</CardTitle>
          <CardDescription>
            Join a workspace you were invited to, or create your own below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <Alert className="border border-destructive/30 bg-destructive/10">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <ul className="divide-y">
            {invitations.map((invitation) => (
              <li
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                key={invitation.id}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {invitation.organizationName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    As {ROLE_LABELS[invitation.role].toLowerCase()}
                  </p>
                </div>
                <ButtonSpinner
                  disabled={isPending}
                  onClick={() => join(invitation.id)}
                  spin={joining === invitation.id}
                  type="button"
                >
                  Join
                </ButtonSpinner>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
};
