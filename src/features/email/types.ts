export const EMAIL_KINDS = [
  "invitation",
  "ticket_confirmation",
  "ticket_reply",
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export const EMAIL_STATUSES = ["pending", "sent", "failed"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];
