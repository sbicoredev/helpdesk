import { LockIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { AttachmentList } from "~/features/attachments/components/attachment-list";
import { cn } from "~/lib/utils";

import { formatTime } from "../format-time";
import type { TicketDetail, TicketMessage } from "../types";
import { Initials } from "./initials";

/**
 * The customer speaks from the left, the team from the right. A private note
 * must never be mistaken for a reply: besides the colour it has a dashed
 * border, a lock and a sentence, so it reads the same without colour.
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
    <li className={cn("flex gap-3", !isCustomer && "flex-row-reverse")}>
      <Initials
        className={cn(!isCustomer && "bg-primary text-primary-foreground")}
        name={message.authorName}
      />
      <div
        className={cn(
          "flex max-w-[min(36rem,85%)] min-w-0 flex-col gap-1.5 rounded-xl border px-4 py-3",
          isCustomer ? "rounded-tl-sm bg-card" : "rounded-tr-sm",
          isNote && "border-dashed border-note-border bg-note",
          !(isNote || isCustomer) && "border-primary/20 bg-accent"
        )}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold">{message.authorName}</span>
          <Badge
            className={cn(isNote && "border-note-border text-note-foreground")}
            variant="outline"
          >
            {isNote ? <LockIcon aria-hidden="true" /> : null}
            {kind}
          </Badge>
          <time
            className="ms-auto ps-2 text-xs text-muted-foreground"
            dateTime={message.createdAt.toISOString()}
          >
            {formatTime.format(message.createdAt)} UTC
          </time>
        </div>
        {isNote ? (
          <p className="text-xs text-note-foreground">
            Only your team can see this. The customer cannot.
          </p>
        ) : null}
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
          {message.body}
        </p>
        <AttachmentList attachments={message.attachments} />
      </div>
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
  <div className="space-y-5">
    <div className="space-y-1 border-b pb-4">
      <h1 className="text-xl break-words lg:text-xl">
        #{ticket.number} {ticket.subject}
      </h1>
      <p className="text-sm break-words text-muted-foreground">
        From {ticket.requesterName} ({ticket.requesterEmail}), opened{" "}
        {formatTime.format(ticket.createdAt)} UTC.
      </p>
    </div>
    <ol aria-label="Conversation" className="flex flex-col gap-4">
      {messages.map((message) => (
        <MessageItem key={message.id} message={message} />
      ))}
    </ol>
  </div>
);
