import { parseSearchQuery } from "./search-query";
import type { TicketStatus } from "./types";
import { isTicketStatus } from "./types";

export const ASSIGNEE_FILTERS = ["me", "unassigned"] as const;
export type AssigneeFilter = (typeof ASSIGNEE_FILTERS)[number];

/** Tickets with a clock still running past its due time. */
export const TARGET_FILTERS = ["overdue"] as const;
export type TargetFilter = (typeof TARGET_FILTERS)[number];

/** `due` puts the ticket whose next due time is earliest, or past, first. */
export const TICKET_SORTS = ["due"] as const;
export type TicketSort = (typeof TICKET_SORTS)[number];

export type TicketFilters = {
  /** Words, a ticket number or the start of an email address. */
  query?: string;
  status?: TicketStatus;
  assignee?: AssigneeFilter;
  targets?: TargetFilter;
  sort?: TicketSort;
};

type Param = string | string[] | undefined;

const isAssigneeFilter = (value: unknown): value is AssigneeFilter =>
  ASSIGNEE_FILTERS.some((filter) => filter === value);

const isTargetFilter = (value: unknown): value is TargetFilter =>
  TARGET_FILTERS.some((filter) => filter === value);

const isTicketSort = (value: unknown): value is TicketSort =>
  TICKET_SORTS.some((sort) => sort === value);

/** The search in `?q=`, the filters in `?status=`, `?assignee=` and `?targets=`, and the order in `?sort=`; anything else is ignored. */
export function parseTicketFilters(params: {
  q?: Param;
  status?: Param;
  assignee?: Param;
  targets?: Param;
  sort?: Param;
}): TicketFilters {
  const filters: TicketFilters = {};
  const query = parseSearchQuery(params.q);
  if (query) {
    filters.query = query;
  }
  if (isTicketStatus(params.status)) {
    filters.status = params.status;
  }
  if (isAssigneeFilter(params.assignee)) {
    filters.assignee = params.assignee;
  }
  if (isTargetFilter(params.targets)) {
    filters.targets = params.targets;
  }
  if (isTicketSort(params.sort)) {
    filters.sort = params.sort;
  }
  return filters;
}

/** The address of a page of the list with the given filters and order kept. */
export function ticketListHref(filters: TicketFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.query) {
    params.set("q", filters.query);
  }
  if (filters.status) {
    params.set("status", filters.status);
  }
  if (filters.assignee) {
    params.set("assignee", filters.assignee);
  }
  if (filters.targets) {
    params.set("targets", filters.targets);
  }
  if (filters.sort) {
    params.set("sort", filters.sort);
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const text = params.toString();
  return text ? `/dashboard/tickets?${text}` : "/dashboard/tickets";
}

/** Whether the list is narrowed, by a search or a filter. The order does not narrow it. */
export const hasTicketFilters = (filters: TicketFilters) =>
  filters.query !== undefined ||
  filters.status !== undefined ||
  filters.assignee !== undefined ||
  filters.targets !== undefined;
