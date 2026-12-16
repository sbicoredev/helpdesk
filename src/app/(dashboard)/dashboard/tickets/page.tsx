import type { Metadata } from "next";

import { Container } from "~/components/container";
import { TicketList } from "~/features/tickets/components/ticket-list";
import { parsePageNumber } from "~/features/tickets/page-number";
import { getTicketPage } from "~/features/tickets/server/ticket-service";
import { publicPageUrl } from "~/features/workspaces/public-page-url";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Tickets",
};

type Props = { searchParams: Promise<{ page?: string | string[] }> };

export default async function TicketsPage({ searchParams }: Props) {
  const page = parsePageNumber((await searchParams).page);
  const { claims, membership } = await requireMembership();
  const { tickets, hasOlder } = await getTicketPage(
    claims,
    membership.organizationId,
    page
  );

  return (
    <Container className="space-y-4" variant="constrained">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Tickets</h2>
        <p className="text-muted-foreground">
          What customers have sent to {membership.organizationName}, most
          recently active first.
        </p>
      </div>
      <TicketList
        hasOlder={hasOlder}
        page={page}
        publicPageUrl={publicPageUrl(membership.organizationSlug)}
        tickets={tickets}
      />
    </Container>
  );
}
