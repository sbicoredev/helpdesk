import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { AttachmentList } from "~/features/attachments/components/attachment-list";
import { TICKET_STATUS_LABELS } from "~/features/tickets/types";

import type { TicketThread as Thread } from "../server/repository";

// Fixed to UTC and labelled so: the server does not know the reader's time zone.
const formatTime = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export const TicketThread = ({
  thread,
  token,
}: {
  thread: Thread;
  token: string;
}) => (
  <Card>
    <CardHeader>
      <div className="flex items-start justify-between gap-3">
        <CardTitle className="min-w-0">
          <h1 className="text-2xl font-medium wrap-break-word whitespace-normal lg:text-2xl">
            #{thread.number} {thread.subject}
          </h1>
        </CardTitle>
        <Badge variant="secondary">{TICKET_STATUS_LABELS[thread.status]}</Badge>
      </div>
      <CardDescription>
        Your request to {thread.company}, sent{" "}
        {formatTime.format(thread.createdAt)} UTC. Anyone with this link can
        read and reply, so keep it to yourself.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <ol className="flex flex-col gap-4">
        {thread.messages.map((message) => (
          <li
            className="flex flex-col gap-1 rounded-lg border p-3"
            key={`${message.createdAt.toISOString()}-${message.authorName}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">
                {message.authorName}
                {message.authorType === "agent" ? ` (${thread.company})` : ""}
              </span>
              <time
                className="text-muted-foreground"
                dateTime={message.createdAt.toISOString()}
              >
                {formatTime.format(message.createdAt)} UTC
              </time>
            </div>
            <p className="text-sm break-words whitespace-pre-wrap">
              {message.body}
            </p>
            <AttachmentList attachments={message.attachments} token={token} />
          </li>
        ))}
      </ol>
    </CardContent>
  </Card>
);
