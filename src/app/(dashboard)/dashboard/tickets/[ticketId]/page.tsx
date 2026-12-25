import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Container } from "~/components/container";
import { buttonVariants } from "~/components/ui/button";
import { TicketPresence } from "~/features/presence";
import { Initials } from "~/features/tickets/components/initials";
import { MessageComposer } from "~/features/tickets/components/message-composer";
import { RevokeTicketLinksButton } from "~/features/tickets/components/revoke-ticket-links-button";
import { TargetStatus } from "~/features/tickets/components/target-status";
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

  const { ticket, assignees, messages } = conversation;

  return (
    <Container className="space-y-4" variant="constrained">
      <Link
        className={buttonVariants({ size: "sm", variant: "ghost" })}
        href="/dashboard/tickets"
      >
        <ArrowLeftIcon data-icon="inline-start" />
        All tickets
      </Link>
      <TicketPresence
        ticketId={ticket.id}
        updatedAt={ticket.updatedAt.toISOString()}
      >
        <div className="grid items-start gap-4 @4xl/main:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-4">
            <div className="rounded-xl border bg-card p-4 lg:p-6">
              <TicketConversation messages={messages} ticket={ticket} />
            </div>
            <MessageComposer
              requesterName={ticket.requesterName}
              ticketId={ticket.id}
            />
          </div>
          <aside
            aria-label="Ticket details"
            className="divide-y rounded-xl border bg-card text-sm *:p-4 @4xl/main:sticky @4xl/main:top-4"
          >
            <TicketProperties
              assigneeId={ticket.assigneeId}
              assignees={assignees}
              currentUserId={user.id}
              priority={ticket.priority}
              status={ticket.status}
              ticketId={ticket.id}
            />
            <div className="space-y-2">
              <h2 className="text-sm lg:text-sm">Response targets</h2>
              <TargetStatus label="First reply" state={ticket.firstReply} />
              <TargetStatus label="Resolution" state={ticket.resolution} />
            </div>
            <div className="space-y-2">
              <h2 className="text-sm lg:text-sm">Customer</h2>
              <div className="flex items-center gap-3">
                <Initials name={ticket.requesterName} />
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    {ticket.requesterName}
                  </p>
                  <p className="text-xs break-all text-muted-foreground">
                    {ticket.requesterEmail}
                  </p>
                </div>
              </div>
            </div>
            <div>
              <RevokeTicketLinksButton ticketId={ticket.id} />
            </div>
          </aside>
        </div>
      </TicketPresence>
    </Container>
  );
}
