import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Container } from "~/components/container";
import { buttonVariants } from "~/components/ui/button";
import { TicketPresence } from "~/features/presence";
import { MessageComposer } from "~/features/tickets/components/message-composer";
import { RevokeTicketLinksButton } from "~/features/tickets/components/revoke-ticket-links-button";
import { TicketConversation } from "~/features/tickets/components/ticket-conversation";
import { TicketProperties } from "~/features/tickets/components/ticket-properties";
import { ticketIdSchema } from "~/features/tickets/schemas";
import { getTicketConversation } from "~/features/tickets/server/ticket-service";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Ticket",
};

type Props = { params: Promise<{ ticketId: string }> };

export default async function TicketPage({ params }: Props) {
  const { ticketId } = await params;
  const { user, claims, membership } = await requireMembership();
  const id = ticketIdSchema.safeParse(ticketId);
  if (!id.success) {
    notFound();
  }
  const conversation = await getTicketConversation(
    claims,
    membership.organizationId,
    id.data
  );
  if (!conversation) {
    notFound();
  }

  return (
    <Container className="space-y-4" variant="narrow">
      <Link
        className={buttonVariants({ size: "sm", variant: "ghost" })}
        href="/dashboard/tickets"
      >
        <ArrowLeftIcon data-icon="inline-start" />
        All tickets
      </Link>
      <TicketPresence
        ticketId={conversation.ticket.id}
        updatedAt={conversation.ticket.updatedAt.toISOString()}
      >
        <TicketConversation
          controls={
            <TicketProperties
              assigneeId={conversation.ticket.assigneeId}
              assignees={conversation.assignees}
              currentUserId={user.id}
              priority={conversation.ticket.priority}
              status={conversation.ticket.status}
              ticketId={conversation.ticket.id}
            />
          }
          messages={conversation.messages}
          ticket={conversation.ticket}
        />
        <MessageComposer
          requesterName={conversation.ticket.requesterName}
          ticketId={conversation.ticket.id}
        />
        <RevokeTicketLinksButton ticketId={conversation.ticket.id} />
      </TicketPresence>
    </Container>
  );
}
