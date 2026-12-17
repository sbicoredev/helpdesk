export const TICKET_STATUSES = ["open", "pending", "resolved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  pending: "Waiting for reply",
  resolved: "Resolved",
};

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const TICKETS_PAGE_SIZE = 25;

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
};

export type TicketDetail = {
  id: string;
  number: number;
  subject: string;
  requesterName: string;
  requesterEmail: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: Date;
  updatedAt: Date;
};
