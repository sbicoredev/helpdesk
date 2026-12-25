import Link from "next/link";

import { cn } from "~/lib/utils";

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

const TARGET_OPTIONS = [
  { label: "Any", targets: undefined },
  { label: "Overdue", targets: "overdue" },
] as const;

const SORT_OPTIONS = [
  { label: "Latest activity", sort: undefined },
  { label: "Due soonest", sort: "due" },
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
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="flex flex-wrap gap-0.5 rounded-lg bg-secondary p-0.5">
      {children}
    </span>
  </div>
);

const Option = ({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: React.ReactNode;
}) => (
  <Link
    aria-current={current ? "true" : undefined}
    className={cn(
      "rounded-md px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
      current && "bg-background text-foreground shadow-xs dark:bg-accent"
    )}
    href={href}
  >
    {children}
  </Link>
);

/**
 * Plain links, so a filtered list has an address that can be bookmarked and
 * shared. Changing a filter or the order goes back to the first page and keeps
 * the others.
 */
export const TicketFilterBar = ({ filters }: { filters: TicketFilters }) => (
  <nav aria-label="Filter tickets" className="flex flex-wrap gap-x-5 gap-y-2">
    <Group label="Status">
      {STATUS_OPTIONS.map(({ label, status }) => (
        <Option
          current={filters.status === status}
          href={ticketListHref({ ...filters, status })}
          key={label}
        >
          {label}
        </Option>
      ))}
    </Group>
    <Group label="Assigned to">
      {ASSIGNEE_OPTIONS.map(({ label, assignee }) => (
        <Option
          current={filters.assignee === assignee}
          href={ticketListHref({ ...filters, assignee })}
          key={label}
        >
          {label}
        </Option>
      ))}
    </Group>
    <Group label="Targets">
      {TARGET_OPTIONS.map(({ label, targets }) => (
        <Option
          current={filters.targets === targets}
          href={ticketListHref({ ...filters, targets })}
          key={label}
        >
          {label}
        </Option>
      ))}
    </Group>
    <Group label="Sort by">
      {SORT_OPTIONS.map(({ label, sort }) => (
        <Option
          current={filters.sort === sort}
          href={ticketListHref({ ...filters, sort })}
          key={label}
        >
          {label}
        </Option>
      ))}
    </Group>
  </nav>
);
