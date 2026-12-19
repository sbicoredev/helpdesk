"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export const TICKET_LIST_REFRESH_MS = 30_000;

/**
 * Re-renders the ticket list on the server every 30 seconds, so tickets that
 * customers and colleagues touch show up without a reload. A hidden tab does
 * not refresh, and the list keeps its filters and page because they live in
 * the URL.
 */
export const TicketListRefresh = () => {
  const { refresh } = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    }, TICKET_LIST_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return null;
};
