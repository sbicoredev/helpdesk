import Link from "next/link";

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
import { Initials } from "./initials";
import { PriorityLabel } from "./priority-label";
import { StatusBadge } from "./status-badge";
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

const COLUMNS = [
  "Conversation",
  "Status",
  "Targets",
  "Assignee",
  "Last activity (UTC)",
];

/** What an empty page says, and the way back from it. */
function describeEmptyList(
  page: number,
  filters: TicketFilters,
  publicPageUrl: string
) {
  if (page > 1) {
    return {
      title: "No more tickets",
      description: "There is nothing on this page.",
      back: { label: "Back to the latest", href: ticketListHref(filters) },
    };
  }
  if (filters.query) {
    return {
      title: "No ticket matches your search",
      description:
        "Try other words, a ticket number, or the start of an email address.",
      back: {
        label: "Clear search",
        href: ticketListHref({ ...filters, query: undefined }),
      },
    };
  }
  if (hasTicketFilters(filters)) {
    return {
      title: "No ticket matches these filters",
      description: "Try other filters, or clear them.",
      back: { label: "Clear filters", href: ticketListHref({}) },
    };
  }
  return {
    title: "No tickets yet",
    description: `Requests appear here as customers send them from ${publicPageUrl}.`,
    back: null,
  };
}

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
    const { title, description, back } = describeEmptyList(
      page,
      filters,
      publicPageUrl
    );
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {back ? (
          <CardContent>
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={back.href}
            >
              {back.label}
            </Link>
          </CardContent>
        ) : null}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left text-sm @max-3xl/main:block">
          <caption className="sr-only">
            {filters.sort === "due"
              ? "Tickets, due soonest first"
              : "Tickets, most recently active first"}
          </caption>
          <thead className="border-b bg-muted/60 text-xs text-muted-foreground @max-3xl/main:sr-only">
            <tr>
              {COLUMNS.map((column) => (
                <th
                  className="px-4 py-2.5 font-semibold"
                  key={column}
                  scope="col"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y @max-3xl/main:block">
            {tickets.map((ticket) => (
              // The subject's link covers the row, so a click anywhere opens it.
              <tr
                className="relative transition-colors hover:bg-accent/50 @max-3xl/main:flex @max-3xl/main:flex-col @max-3xl/main:gap-2 @max-3xl/main:p-4"
                key={ticket.id}
              >
                <td className="w-full max-w-md px-4 py-3 @max-3xl/main:p-0">
                  <div className="flex gap-3">
                    <Initials name={ticket.requesterName} />
                    <div className="min-w-0">
                      <div className="flex gap-1.5">
                        <span className="text-muted-foreground tabular-nums">
                          #{ticket.number}
                        </span>
                        <Link
                          className="font-semibold break-words after:absolute after:inset-0"
                          href={`/dashboard/tickets/${ticket.id}`}
                        >
                          {ticket.subject}
                        </Link>
                      </div>
                      <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        <span className="text-foreground/80">
                          {ticket.requesterName}
                        </span>
                        <span className="break-all">
                          {ticket.requesterEmail}
                        </span>
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap @max-3xl/main:p-0">
                  <div className="flex flex-col items-start gap-1.5 @max-3xl/main:flex-row @max-3xl/main:items-center">
                    <StatusBadge status={ticket.status} />
                    <PriorityLabel priority={ticket.priority} />
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap @max-3xl/main:p-0">
                  <div className="flex flex-col gap-1.5 *:flex-nowrap">
                    <TargetStatus
                      label="First reply"
                      state={ticket.firstReply}
                    />
                    <TargetStatus
                      label="Resolution"
                      state={ticket.resolution}
                    />
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap @max-3xl/main:p-0">
                  {ticket.assigneeName ?? (
                    <span className="text-muted-foreground">Unassigned</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground @max-3xl/main:p-0">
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
    </div>
  );
};
