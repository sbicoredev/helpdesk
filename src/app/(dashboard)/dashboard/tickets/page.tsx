import type { Metadata } from "next";

import { Container } from "~/components/container";
import { TicketFilterBar } from "~/features/tickets/components/ticket-filter-bar";
import { TicketList } from "~/features/tickets/components/ticket-list";
import { TicketListRefresh } from "~/features/tickets/components/ticket-list-refresh";
import { TicketSearch } from "~/features/tickets/components/ticket-search";
import { parsePageNumber } from "~/features/tickets/page-number";
import { getTicketPage } from "~/features/tickets/server/ticket-service";
import { parseTicketFilters } from "~/features/tickets/ticket-filters";
import { publicPageUrl } from "~/features/workspaces/public-page-url";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Tickets",
};

type Param = string | string[] | undefined;
type Props = {
  searchParams: Promise<{
    page?: Param;
    q?: Param;
    status?: Param;
    assignee?: Param;
    targets?: Param;
    sort?: Param;
  }>;
};

export default async function TicketsPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = parsePageNumber(params.page);
  const filters = parseTicketFilters(params);
  const { claims, membership } = await requireMembership();
  const { tickets, hasOlder } = await getTicketPage(
    claims,
    membership.organizationId,
    page,
    filters
  );

  return (
    <Container className="space-y-4" variant="constrained">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">Tickets</h2>
        <p className="text-muted-foreground">
          What customers have sent to {membership.organizationName},{" "}
          {filters.sort === "due"
            ? "due soonest first"
            : "most recently active first"}
          .
        </p>
      </div>
      <TicketListRefresh />
      <TicketSearch filters={filters} />
      <TicketFilterBar filters={filters} />
      <TicketList
        filters={filters}
        hasOlder={hasOlder}
        page={page}
        publicPageUrl={publicPageUrl(membership.organizationSlug)}
        tickets={tickets}
      />
    </Container>
  );
}
