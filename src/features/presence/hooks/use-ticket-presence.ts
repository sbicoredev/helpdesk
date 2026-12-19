"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { PresenceResponse } from "../schemas";
import { presenceResponseSchema } from "../schemas";
import { PRESENCE_POLL_MS } from "../types";

export const fetchPresence = async (
  ticketId: string,
  isReplying: boolean,
  signal?: AbortSignal
): Promise<PresenceResponse> => {
  const response = await fetch(`/api/tickets/${ticketId}/presence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isReplying }),
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Presence check failed with status ${response.status}.`);
  }
  return presenceResponseSchema.parse(await response.json());
};

/**
 * Tells the server this member has the ticket open and returns who else does.
 * The query key includes `isReplying` so starting or stopping a reply reports
 * at once instead of waiting for the next tick. TanStack Query skips the ticks
 * while the tab is hidden, which is what keeps a forgotten tab from costing
 * anything.
 */
export const useTicketPresence = (ticketId: string, isReplying: boolean) =>
  useQuery({
    queryKey: ["ticket-presence", ticketId, isReplying],
    queryFn: ({ signal }) => fetchPresence(ticketId, isReplying, signal),
    refetchInterval: PRESENCE_POLL_MS,
    // The global default of a minute would swallow the refetch on focus.
    staleTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
    // A background poll shouldn't toast.
    meta: { skipGlobalHandler: true },
  });
