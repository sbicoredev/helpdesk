import type { AttachmentSummary } from "~/features/attachments/types";

import type { TargetState } from "./target-state";

export const TICKET_STATUSES = ["open", "pending", "resolved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const isTicketStatus = (value: unknown): value is TicketStatus =>
  TICKET_STATUSES.some((status) => status === value);

export const TICKET_LINK_PURPOSES = ["view", "upload"] as const;

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  pending: "Waiting for reply",
  resolved: "Resolved",
};

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const isTicketPriority = (value: unknown): value is TicketPriority =>
  TICKET_PRIORITIES.some((priority) => priority === value);

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const TICKETS_PAGE_SIZE = 25;
export const DASHBOARD_LIST_SIZE = 5;
export const TARGET_REPORT_DAYS = 30;

/** The limit of `messages_body_length`, for customers and staff alike. */
export const MESSAGE_MAX_LENGTH = 5000;

export const MESSAGE_AUTHOR_TYPES = ["customer", "agent"] as const;
export type MessageAuthorType = (typeof MESSAGE_AUTHOR_TYPES)[number];

export type TicketMessage = {
  id: string;
  authorType: MessageAuthorType;
  authorName: string;
  body: string;
  /** A private note: only the company's staff ever see it. */
  isInternal: boolean;
  createdAt: Date;
  attachments: AttachmentSummary[];
};

export type TicketDetail = {
  id: string;
  number: number;
  subject: string;
  requesterName: string;
  requesterEmail: string;
  status: TicketStatus;
  priority: TicketPriority;
  /** The member working on it, or null while nobody is. */
  assigneeId: string | null;
  createdAt: Date;
  updatedAt: Date;
  firstReply: TargetState;
  resolution: TargetState;
};

/** A member a ticket can be given to. */
export type Assignee = { userId: string; name: string };
