"use client";

import { EyeIcon, PenLineIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { createContext, useContext, useMemo, useState } from "react";

import { useTicketPresence } from "../hooks/use-ticket-presence";
import { summarizeViewers } from "../summarize-viewers";

const ReplyingContext = createContext<(isReplying: boolean) => void>(
  () => undefined
);

/** The composer calls this with whether the member has a reply in progress. */
export const useReportReplying = () => useContext(ReplyingContext);

export const TicketPresence = ({
  ticketId,
  children,
}: {
  ticketId: string;
  children: ReactNode;
}) => {
  const [isReplying, setIsReplying] = useState(false);
  const { data, isError } = useTicketPresence(ticketId, isReplying);
  const summary = useMemo(
    () => (data && !isError ? summarizeViewers(data.viewers) : null),
    [data, isError]
  );

  return (
    <ReplyingContext.Provider value={setIsReplying}>
      <div className="space-y-2 empty:hidden" role="status">
        {summary?.replying ? (
          <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
            <PenLineIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span>
              <strong className="font-medium">{summary.replying}.</strong> Check
              with them before you send yours.
            </span>
          </p>
        ) : null}
        {summary?.viewing ? (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <EyeIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{summary.viewing}.</span>
          </p>
        ) : null}
        {isError ? (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <TriangleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span>Cannot check who else is on this ticket right now.</span>
          </p>
        ) : null}
      </div>
      {children}
    </ReplyingContext.Provider>
  );
};
