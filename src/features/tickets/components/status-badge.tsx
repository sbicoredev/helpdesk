import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";

import type { TicketStatus } from "../types";
import { TICKET_STATUS_LABELS } from "../types";

const DOTS: Record<TicketStatus, string> = {
  open: "bg-primary",
  pending: "bg-chart-2",
  resolved: "bg-success",
};

/** The word says the status; the dot only helps the eye find it. */
export const StatusBadge = ({ status }: { status: TicketStatus }) => (
  <Badge variant="outline">
    <span
      aria-hidden="true"
      className={cn("size-1.5 rounded-full", DOTS[status])}
    />
    {TICKET_STATUS_LABELS[status]}
  </Badge>
);
