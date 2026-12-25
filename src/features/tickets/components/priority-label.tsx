import { cn } from "~/lib/utils";

import type { TicketPriority } from "../types";
import { TICKET_PRIORITY_LABELS } from "../types";

const LEVELS: Record<TicketPriority, number> = {
  low: 1,
  normal: 2,
  high: 3,
  urgent: 4,
};

/** Signal bars beside the word, so a column of priorities can be scanned. */
export const PriorityLabel = ({ priority }: { priority: TicketPriority }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
    <span aria-hidden="true" className="flex h-3 items-end gap-px">
      {["h-1", "h-1.5", "h-2", "h-3"].map((height, index) => (
        <span
          className={cn(
            "w-0.5 rounded-full",
            height,
            index < LEVELS[priority] ? "bg-foreground/70" : "bg-foreground/20",
            priority === "urgent" && "bg-destructive"
          )}
          key={height}
        />
      ))}
    </span>
    {TICKET_PRIORITY_LABELS[priority]}
  </span>
);
