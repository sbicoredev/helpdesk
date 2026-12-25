import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { AttachmentList } from "~/features/attachments/components/attachment-list";
import { StatusBadge } from "~/features/tickets/components/status-badge";
import { cn } from "~/lib/utils";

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
          <h1 className="text-xl wrap-break-word lg:text-xl">
            #{thread.number} {thread.subject}
          </h1>
        </CardTitle>
        <StatusBadge status={thread.status} />
      </div>
      <CardDescription>
        Your request to {thread.company}, sent{" "}
        {formatTime.format(thread.createdAt)} UTC. Anyone with this link can
        read and reply, so keep it to yourself.
      </CardDescription>
    </CardHeader>
    <CardContent>
      {/* The reader's own messages sit on the right, the company's on the left. */}
      <ol className="flex flex-col gap-4">
        {thread.messages.map((message) => (
          <li
            className={cn(
              "flex max-w-[92%] flex-col gap-1.5 rounded-xl border px-4 py-3",
              message.authorType === "agent"
                ? "self-start rounded-tl-sm bg-muted"
                : "self-end rounded-tr-sm border-primary/20 bg-accent"
            )}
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
