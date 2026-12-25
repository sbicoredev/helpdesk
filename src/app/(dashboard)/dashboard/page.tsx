import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "~/components/container";
import { PageHeader } from "~/components/page-header";
import {
  PriorityChart,
  TargetOutcomesChart,
  TicketTrendChart,
  WorkloadChart,
} from "~/features/tickets/components/dashboard-charts";
import { DashboardTicketList } from "~/features/tickets/components/dashboard-ticket-list";
import { getDashboard } from "~/features/tickets/server/ticket-service";
import { ticketListHref } from "~/features/tickets/ticket-filters";
import { requireMembership } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const { claims, membership } = await requireMembership();
  const { counts, due, mine, recent, outcomes, daily, priorities, workload } =
    await getDashboard(claims, membership.organizationId);
  const queue: { label: string; count: number; href: string; note?: string }[] =
    [
      {
        label: "Open",
        count: counts.open,
        href: ticketListHref({ status: "open" }),
      },
      {
        label: "Waiting for reply",
        count: counts.pending,
        href: ticketListHref({ status: "pending" }),
      },
      {
        label: "Unassigned",
        count: counts.unassigned,
        href: ticketListHref({ assignee: "unassigned" }),
        note: "Not resolved, and nobody has them",
      },
    ];

  return (
    <Container className="space-y-4">
      <PageHeader
        description={`The queue at ${membership.organizationName} right now.`}
        title="Dashboard"
      />
      {/* One strip, not three cards: these are three views of one queue. */}
      <ul
        aria-label="Ticket queue"
        className="grid divide-y overflow-hidden rounded-xl border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        {queue.map(({ label, count, href, note }) => (
          <li key={label}>
            <Link
              className="block h-full px-5 py-4 transition-colors outline-none hover:bg-accent/50 focus-visible:bg-accent"
              href={href}
            >
              <span className="block text-sm text-muted-foreground">
                {label}
              </span>
              <span className="block text-3xl font-bold tabular-nums">
                {count}
              </span>
              {note ? (
                <span className="block text-xs text-muted-foreground">
                  {note}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <TicketTrendChart className="lg:col-span-2" daily={daily} />
        <DashboardTicketList
          empty="No clock is running."
          link={{
            href: ticketListHref({ sort: "due" }),
            label: "All tickets by due time",
          }}
          tickets={due}
          title="Needs attention"
        />
        <DashboardTicketList
          empty="Nothing unresolved is assigned to you."
          link={{
            href: ticketListHref({ assignee: "me" }),
            label: "All assigned to you",
          }}
          tickets={mine}
          title="My tickets"
        />
        <PriorityChart priorities={priorities} />
        <WorkloadChart workload={workload} />
        <DashboardTicketList
          empty="No tickets yet."
          link={{ href: ticketListHref({}), label: "All tickets" }}
          tickets={recent}
          title="Recent activity"
        />
        <TargetOutcomesChart outcomes={outcomes} />
      </div>
    </Container>
  );
}
