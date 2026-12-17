import Link from "next/link";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { formatTime } from "../format-time";
import type { TicketPriority, TicketStatus } from "../types";
import { TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS } from "../types";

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
};

const pageHref = (page: number) =>
  page === 1 ? "/dashboard/tickets" : `/dashboard/tickets?page=${page}`;

export const TicketList = ({
  tickets,
  page,
  hasOlder,
  publicPageUrl,
}: {
  tickets: TicketRow[];
  page: number;
  hasOlder: boolean;
  publicPageUrl: string;
}) => {
  if (tickets.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            {page === 1 ? "No tickets yet" : "No more tickets"}
          </CardTitle>
          <CardDescription>
            {page === 1
              ? `Requests appear here as customers send them from ${publicPageUrl}.`
              : "There is nothing on this page."}
          </CardDescription>
        </CardHeader>
        {page > 1 ? (
          <CardContent>
            <Button
              nativeButton={false}
              render={<Link href={pageHref(1)} />}
              variant="outline"
            >
              Back to the latest
            </Button>
          </CardContent>
        ) : null}
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <caption className="sr-only">
              Tickets, most recently active first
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
              <Button
                nativeButton={false}
                render={<Link href={pageHref(page - 1)} />}
                variant="outline"
              >
                Newer
              </Button>
            ) : (
              <span />
            )}
            {hasOlder ? (
              <Button
                nativeButton={false}
                render={<Link href={pageHref(page + 1)} />}
                variant="outline"
              >
                Older
              </Button>
            ) : null}
          </nav>
        ) : null}
      </CardContent>
    </Card>
  );
};
