import { Badge } from "~/components/ui/badge";

import { formatDuration } from "../format-duration";
import type { TargetState } from "../target-state";
import { describeTargetState } from "../target-state";

const VARIANTS = {
  remaining: "outline",
  paused: "secondary",
  met: "secondary",
  missed: "destructive",
} as const;

/**
 * One target as a label and a badge. The words carry the meaning ("Missed by
 * 2 h", "Paused, 5 h left"); the colour only backs them up.
 */
export const TargetStatus = ({
  label,
  state,
}: {
  label: string;
  state: TargetState;
}) => (
  <span className="flex flex-wrap items-center gap-1.5 text-xs">
    <span className="text-muted-foreground">{label}</span>
    <Badge
      className={state.kind === "met" ? "text-success" : undefined}
      variant={VARIANTS[state.kind]}
    >
      {describeTargetState(state, formatDuration)}
    </Badge>
  </span>
);
