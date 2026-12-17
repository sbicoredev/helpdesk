import type { TicketStatus } from "./types";
import { isTicketStatus } from "./types";

export const ASSIGNEE_FILTERS = ["me", "unassigned"] as const;
export type AssigneeFilter = (typeof ASSIGNEE_FILTERS)[number];

export type TicketFilters = {
  status?: TicketStatus;
  assignee?: AssigneeFilter;
};

type Param = string | string[] | undefined;

const isAssigneeFilter = (value: unknown): value is AssigneeFilter =>
  ASSIGNEE_FILTERS.some((filter) => filter === value);

/** The filters in `?status=` and `?assignee=`; anything else is ignored. */
export function parseTicketFilters(params: {
  status?: Param;
  assignee?: Param;
}): TicketFilters {
  const filters: TicketFilters = {};
  if (isTicketStatus(params.status)) {
    filters.status = params.status;
  }
  if (isAssigneeFilter(params.assignee)) {
    filters.assignee = params.assignee;
  }
  return filters;
}

/** The address of a page of the list with the given filters kept. */
export function ticketListHref(filters: TicketFilters, page = 1) {
  const query = new URLSearchParams();
  if (filters.status) {
    query.set("status", filters.status);
  }
  if (filters.assignee) {
    query.set("assignee", filters.assignee);
  }
  if (page > 1) {
    query.set("page", String(page));
  }
  const text = query.toString();
  return text ? `/dashboard/tickets?${text}` : "/dashboard/tickets";
}

export const hasTicketFilters = (filters: TicketFilters) =>
  filters.status !== undefined || filters.assignee !== undefined;
