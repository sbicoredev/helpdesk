import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";

import type { TargetState } from "../target-state";
import type { TicketStatus } from "../types";
import { StatusBadge } from "./status-badge";
import { TargetStatus } from "./target-status";

type DashboardTicket = {
  id: string;
  number: number;
  subject: string;
  requesterName: string;
  status: TicketStatus;
  firstReply: TargetState;
  resolution: TargetState;
};

export const DashboardTicketList = ({
  title,
  tickets,
  empty,
  link,
}: {
  title: string;
  tickets: DashboardTicket[];
  empty: string;
  link: { href: string; label: string };
}) => (
  <section aria-label={title}>
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base lg:text-base">{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {tickets.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y text-sm">
            {tickets.map((ticket) => (
              <li className="space-y-1.5 py-3 first:pt-0" key={ticket.id}>
                <div className="flex items-start justify-between gap-3">
                  <Link
                    className="font-medium break-words underline-offset-4 hover:underline"
                    href={`/dashboard/tickets/${ticket.id}`}
                  >
                    #{ticket.number} {ticket.subject}
                  </Link>
                  <StatusBadge status={ticket.status} />
                </div>
                <div className="text-muted-foreground">
                  {ticket.requesterName}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <TargetStatus label="First reply" state={ticket.firstReply} />
                  <TargetStatus label="Resolution" state={ticket.resolution} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link
          className="inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline"
          href={link.href}
        >
          {link.label}
        </Link>
      </CardContent>
    </Card>
  </section>
);
