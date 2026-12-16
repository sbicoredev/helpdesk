import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { UserAvatar } from "~/components/user-avatar";

import type { TeamMember, WorkspaceRole } from "../types";
import { ROLE_LABELS } from "../types";
import { MemberActions } from "./member-actions";

export const TeamMembers = ({
  members,
  currentUserId,
  callerRole,
}: {
  members: TeamMember[];
  currentUserId: string;
  callerRole: WorkspaceRole;
}) => (
  <Card>
    <CardHeader>
      <CardTitle>Members</CardTitle>
      <CardDescription>
        {members.length === 1
          ? "Just you so far."
          : `${members.length} people work in this workspace.`}
      </CardDescription>
    </CardHeader>
    <CardContent>
      <ul className="divide-y">
        {members.map((member) => (
          <li
            className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
            key={member.userId}
          >
            <UserAvatar alt={member.name} src={member.image} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {member.name || member.email}
                {member.userId === currentUserId ? (
                  <span className="ms-2 font-normal text-muted-foreground">
                    (you)
                  </span>
                ) : null}
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {member.email}
              </p>
            </div>
            <Badge variant={member.role === "agent" ? "secondary" : "default"}>
              {ROLE_LABELS[member.role]}
            </Badge>
            {callerRole === "agent" ? null : (
              // Kept on rows without a menu so the badges stay in line.
              <div className="size-8 shrink-0">
                {member.role !== "owner" &&
                member.userId !== currentUserId &&
                (callerRole === "owner" || member.role === "agent") ? (
                  <MemberActions
                    canChangeRole={callerRole === "owner"}
                    name={member.name || member.email}
                    role={member.role}
                    userId={member.userId}
                  />
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
    </CardContent>
  </Card>
);
