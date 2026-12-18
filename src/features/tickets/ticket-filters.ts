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

/** The filters in `?status=`, `?assignee=` and `?targets=`, and the order in `?sort=`; anything else is ignored. */
export function parseTicketFilters(params: {
  status?: Param;
  assignee?: Param;
  targets?: Param;
  sort?: Param;
}): TicketFilters {
  const filters: TicketFilters = {};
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
  const query = new URLSearchParams();
  if (filters.status) {
    query.set("status", filters.status);
  }
  if (filters.assignee) {
    query.set("assignee", filters.assignee);
  }
  if (filters.targets) {
    query.set("targets", filters.targets);
  }
  if (filters.sort) {
    query.set("sort", filters.sort);
  }
  if (page > 1) {
    query.set("page", String(page));
  }
  const text = query.toString();
  return text ? `/dashboard/tickets?${text}` : "/dashboard/tickets";
}

/** Whether the list is narrowed. The order does not narrow it. */
export const hasTicketFilters = (filters: TicketFilters) =>
  filters.status !== undefined ||
  filters.assignee !== undefined ||
  filters.targets !== undefined;
