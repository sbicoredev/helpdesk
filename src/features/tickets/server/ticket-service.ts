import "server-only";

import type { JwtPayload } from "@supabase/supabase-js";

import { withRls } from "~/server/db/client";

import { TICKETS_PAGE_SIZE } from "../types";
import { listTickets } from "./repository";

/**
 * One page of the company's tickets. It reads one row more than it shows: that
 * row only says there is an older page, so no count of the whole table is needed.
 */
export async function getTicketPage(
  claims: JwtPayload,
  organizationId: string,
  page: number
) {
  const rows = await withRls(claims, (tx) =>
    listTickets(tx, organizationId, {
      limit: TICKETS_PAGE_SIZE + 1,
      offset: (page - 1) * TICKETS_PAGE_SIZE,
    })
  );
  return {
    tickets: rows.slice(0, TICKETS_PAGE_SIZE),
    hasOlder: rows.length > TICKETS_PAGE_SIZE,
  };
}
