"use client";

import { EyeIcon, PenLineIcon, TriangleAlertIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { useTicketPresence } from "../hooks/use-ticket-presence";
import { summarizeViewers } from "../summarize-viewers";

const ReplyingContext = createContext<(isReplying: boolean) => void>(
  () => undefined
);

/** The composer calls this with whether the member has a reply in progress. */
export const useReportReplying = () => useContext(ReplyingContext);

/**
 * `updatedAt` is when the ticket last changed as of the render that produced
 * this page, as an ISO 8601 string. A poll that reports a later change means
 * someone else touched the ticket, so the page re-renders on the server.
 */
export const TicketPresence = ({
  ticketId,
  updatedAt,
  children,
}: {
  ticketId: string;
  updatedAt: string;
  children: ReactNode;
}) => {
  const { refresh } = useRouter();
  const [isReplying, setIsReplying] = useState(false);
  const { data, isError } = useTicketPresence(ticketId, isReplying);
  const polledUpdatedAt = data?.updatedAt;

  useEffect(() => {
    // Strictly later, not different: after this member's own action the page
    // is already ahead of the last poll, and refreshing then would be wasted.
    if (
      polledUpdatedAt &&
      Date.parse(polledUpdatedAt) > Date.parse(updatedAt)
    ) {
      refresh();
    }
  }, [polledUpdatedAt, updatedAt, refresh]);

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
