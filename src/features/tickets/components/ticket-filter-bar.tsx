import Link from "next/link";

import { buttonVariants } from "~/components/ui/button";

import type { TicketFilters } from "../ticket-filters";
import { ticketListHref } from "../ticket-filters";
import { TICKET_STATUS_LABELS, TICKET_STATUSES } from "../types";

const STATUS_OPTIONS = [
  { label: "Any status", status: undefined },
  ...TICKET_STATUSES.map((status) => ({
    label: TICKET_STATUS_LABELS[status],
    status,
  })),
];

const ASSIGNEE_OPTIONS = [
  { label: "Anyone", assignee: undefined },
  { label: "Mine", assignee: "me" },
  { label: "Unassigned", assignee: "unassigned" },
] as const;

const Group = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <div
    aria-label={label}
    className="flex flex-wrap items-center gap-2"
    role="group"
  >
    <span className="text-sm text-muted-foreground">{label}</span>
    {children}
  </div>
);

/**
 * Plain links, so a filtered list has an address that can be bookmarked and
 * shared. Changing a filter goes back to the first page and keeps the other.
 */
export const TicketFilterBar = ({ filters }: { filters: TicketFilters }) => (
  <nav aria-label="Filter tickets" className="flex flex-wrap gap-x-6 gap-y-2">
    <Group label="Status">
      {STATUS_OPTIONS.map(({ label, status }) => {
        const current = filters.status === status;
        return (
          <Link
            aria-current={current ? "true" : undefined}
            className={buttonVariants({
              size: "sm",
              variant: current ? "secondary" : "outline",
            })}
            href={ticketListHref({ ...filters, status })}
            key={label}
          >
            {label}
          </Link>
        );
      })}
    </Group>
    <Group label="Assigned to">
      {ASSIGNEE_OPTIONS.map(({ label, assignee }) => {
        const current = filters.assignee === assignee;
        return (
          <Link
            aria-current={current ? "true" : undefined}
            className={buttonVariants({
              size: "sm",
              variant: current ? "secondary" : "outline",
            })}
            href={ticketListHref({ ...filters, assignee })}
            key={label}
          >
            {label}
          </Link>
        );
      })}
    </Group>
  </nav>
);
