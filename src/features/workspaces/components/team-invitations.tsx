import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import type { TeamInvitation, WorkspaceRole } from "../types";
import { ROLE_LABELS } from "../types";
import { RevokeInvitationButton } from "./revoke-invitation-button";

const DATE_FORMAT = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export const TeamInvitations = ({
  invitations,
  callerRole,
}: {
  invitations: TeamInvitation[];
  callerRole: WorkspaceRole;
}) => {
  if (invitations.length === 0) {
    return null;
  }
  const now = Date.now();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Waiting to join</CardTitle>
        <CardDescription>
          Invitations nobody has accepted yet. Revoke one to take it back.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {invitations.map((invitation) => {
            const expired = invitation.expiresAt.getTime() <= now;
            return (
              <li
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                key={invitation.id}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {invitation.email}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {expired
                      ? "Expired"
                      : `Expires ${DATE_FORMAT.format(invitation.expiresAt)}`}
                  </p>
                </div>
                <Badge variant="secondary">
                  {ROLE_LABELS[invitation.role]}
                </Badge>
                {callerRole === "owner" || invitation.role === "agent" ? (
                  <RevokeInvitationButton
                    email={invitation.email}
                    invitationId={invitation.id}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
};
