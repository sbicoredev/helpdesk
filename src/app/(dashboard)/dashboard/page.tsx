import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "~/components/container";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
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
    <Container className="space-y-6">
      <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
      <ul aria-label="Ticket queue" className="grid gap-4 sm:grid-cols-3">
        {queue.map(({ label, count, href, note }) => (
          <li key={label}>
            <Link className="block rounded-xl" href={href}>
              <Card className="transition-colors hover:bg-muted/50">
                <CardHeader>
                  <CardDescription>{label}</CardDescription>
                  <CardTitle className="text-4xl tabular-nums">
                    {count}
                  </CardTitle>
                  {note ? (
                    <CardDescription className="text-xs">
                      {note}
                    </CardDescription>
                  ) : null}
                </CardHeader>
              </Card>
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
