import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { UserAvatar } from "~/components/user-avatar";

import type { TeamMember } from "../types";
import { ROLE_LABELS } from "../types";

export const TeamMembers = ({
  members,
  currentUserId,
}: {
  members: TeamMember[];
  currentUserId: string;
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
          </li>
        ))}
      </ul>
    </CardContent>
  </Card>
);
