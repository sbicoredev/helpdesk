import "server-only";

import { cache } from "react";

import type { SubmitTicketInput } from "../schemas";
import { findPublicWorkspace, insertTicket } from "./repository";
import { toSubmitTicketError } from "./submit-ticket-error";

/** Cached per request: a page and its metadata both ask. */
export const getPublicWorkspace = cache(findPublicWorkspace);

export async function submitTicket(input: SubmitTicketInput) {
  try {
    await insertTicket(input);
  } catch (error) {
    throw toSubmitTicketError(error) ?? error;
  }
}
