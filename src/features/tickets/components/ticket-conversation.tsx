import { LockIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { cn } from "~/lib/utils";

import { formatTime } from "../format-time";
import type { TicketDetail, TicketMessage } from "../types";
import { TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS } from "../types";

/**
 * A private note must never be mistaken for a reply: besides the colour it has
 * a dashed border, a lock and a sentence, so it reads the same without colour.
 */
const MessageItem = ({ message }: { message: TicketMessage }) => {
  const isNote = message.isInternal;
  const isCustomer = message.authorType === "customer";
  let kind = "Reply";
  if (isNote) {
    kind = "Private note";
  } else if (isCustomer) {
    kind = "Customer";
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-1 rounded-lg border p-3",
        isNote && "border-dashed border-amber-500/70 bg-amber-500/10",
        !(isNote || isCustomer) && "border-primary/30 bg-primary/5"
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{message.authorName}</span>
          <Badge variant={isNote ? "outline" : "secondary"}>
            {isNote ? <LockIcon aria-hidden="true" /> : null}
            {kind}
          </Badge>
        </span>
        <time
          className="text-muted-foreground"
          dateTime={message.createdAt.toISOString()}
        >
          {formatTime.format(message.createdAt)} UTC
        </time>
      </div>
      {isNote ? (
        <p className="text-xs text-muted-foreground">
          Only your team can see this. The customer cannot.
        </p>
      ) : null}
      <p className="text-sm break-words whitespace-pre-wrap">{message.body}</p>
    </li>
  );
};

export const TicketConversation = ({
  ticket,
  messages,
}: {
  ticket: TicketDetail;
  messages: TicketMessage[];
}) => (
  <Card>
    <CardHeader>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardTitle className="text-2xl break-words">
          #{ticket.number} {ticket.subject}
        </CardTitle>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">
            {TICKET_STATUS_LABELS[ticket.status]}
          </Badge>
          <Badge variant="outline">
            {TICKET_PRIORITY_LABELS[ticket.priority]} priority
          </Badge>
        </div>
      </div>
      <CardDescription className="break-words">
        From {ticket.requesterName} ({ticket.requesterEmail}), opened{" "}
        {formatTime.format(ticket.createdAt)} UTC.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <ol aria-label="Conversation" className="flex flex-col gap-3">
        {messages.map((message) => (
          <MessageItem key={message.id} message={message} />
        ))}
      </ol>
    </CardContent>
  </Card>
);
