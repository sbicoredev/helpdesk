import "server-only";

import { cache } from "react";

import type { SubmitTicketInput } from "../schemas";
import { hashTicketToken, isTicketToken } from "../ticket-token";
import {
  findPublicWorkspace,
  findTicketThread,
  insertTicket,
} from "./repository";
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

/** Cached per request: the page and its metadata both ask. */
export const getTicketThread = cache(async (token: string) =>
  isTicketToken(token) ? await findTicketThread(hashTicketToken(token)) : null
);
