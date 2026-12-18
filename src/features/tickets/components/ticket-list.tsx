import Link from "next/link";

import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { formatTime } from "../format-time";
import type { TargetState } from "../target-state";
import type { TicketFilters } from "../ticket-filters";
import { hasTicketFilters, ticketListHref } from "../ticket-filters";
import type { TicketPriority, TicketStatus } from "../types";
import { TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS } from "../types";
import { TargetStatus } from "./target-status";

export type TicketRow = {
  id: string;
  number: number;
  subject: string;
  requesterName: string;
  requesterEmail: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeName: string | null;
  updatedAt: Date;
  firstReply: TargetState;
  resolution: TargetState;
};

export const TicketList = ({
  tickets,
  page,
  hasOlder,
  publicPageUrl,
  filters,
}: {
  tickets: TicketRow[];
  page: number;
  hasOlder: boolean;
  publicPageUrl: string;
  filters: TicketFilters;
}) => {
  if (tickets.length === 0) {
    const filtered = hasTicketFilters(filters);
    let title = "No tickets yet";
    let description = `Requests appear here as customers send them from ${publicPageUrl}.`;
    if (page > 1) {
      title = "No more tickets";
      description = "There is nothing on this page.";
    } else if (filtered) {
      title = "No ticket matches these filters";
      description = "Try other filters, or clear them.";
    }
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {page > 1 || filtered ? (
          <CardContent>
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={ticketListHref(page > 1 ? filters : {})}
            >
              {page > 1 ? "Back to the latest" : "Clear filters"}
            </Link>
          </CardContent>
        ) : null}
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <caption className="sr-only">
              {filters.sort === "due"
                ? "Tickets, due soonest first"
                : "Tickets, most recently active first"}
            </caption>
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 pe-3 font-medium" scope="col">
                  No.
                </th>
                <th className="py-2 pe-3 font-medium" scope="col">
                  Subject
                </th>
                <th className="py-2 pe-3 font-medium" scope="col">
                  From
                </th>
                <th className="py-2 pe-3 font-medium" scope="col">
                  Status
                </th>
                <th className="py-2 pe-3 font-medium" scope="col">
                  Priority
                </th>
                <th className="py-2 pe-3 font-medium" scope="col">
                  Targets
                </th>
                <th className="py-2 pe-3 font-medium" scope="col">
                  Assignee
                </th>
                <th className="py-2 font-medium" scope="col">
                  Last activity (UTC)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td className="py-3 pe-3 tabular-nums">#{ticket.number}</td>
                  <td className="max-w-xs py-3 pe-3 font-medium break-words">
                    <Link
                      className="underline-offset-4 hover:underline"
                      href={`/dashboard/tickets/${ticket.id}`}
                    >
                      {ticket.subject}
                    </Link>
                  </td>
                  <td className="py-3 pe-3">
                    <div>{ticket.requesterName}</div>
                    <div className="break-all text-muted-foreground">
                      {ticket.requesterEmail}
                    </div>
                  </td>
                  <td className="py-3 pe-3">
                    <Badge variant="secondary">
                      {TICKET_STATUS_LABELS[ticket.status]}
                    </Badge>
                  </td>
                  <td className="py-3 pe-3">
                    {TICKET_PRIORITY_LABELS[ticket.priority]}
                  </td>
                  <td className="space-y-1 py-3 pe-3">
                    <TargetStatus
                      label="First reply"
                      state={ticket.firstReply}
                    />
                    <TargetStatus
                      label="Resolution"
                      state={ticket.resolution}
                    />
                  </td>
                  <td className="py-3 pe-3">
                    {ticket.assigneeName ?? (
                      <span className="text-muted-foreground">Unassigned</span>
                    )}
                  </td>
                  <td className="py-3 whitespace-nowrap">
                    <time dateTime={ticket.updatedAt.toISOString()}>
                      {formatTime.format(ticket.updatedAt)}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {page > 1 || hasOlder ? (
          <nav
            aria-label="Pages of tickets"
            className="flex items-center justify-between"
          >
            {page > 1 ? (
              <Link
                className={buttonVariants({ variant: "outline" })}
                href={ticketListHref(filters, page - 1)}
              >
                Newer
              </Link>
            ) : (
              <span />
            )}
            {hasOlder ? (
              <Link
                className={buttonVariants({ variant: "outline" })}
                href={ticketListHref(filters, page + 1)}
              >
                Older
              </Link>
            ) : null}
          </nav>
        ) : null}
      </CardContent>
    </Card>
  );
};
