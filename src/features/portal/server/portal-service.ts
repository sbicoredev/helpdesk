import "server-only";

import { cache } from "react";

import { ActionError } from "~/server/actions/action-error";

import type { ReplyToTicketInput, SubmitTicketInput } from "../schemas";
import { hashTicketToken, isTicketToken } from "../ticket-token";
import { LINK_CLOSED_MESSAGE, toReplyError } from "./reply-error";
import {
  findPublicWorkspace,
  findTicketThread,
  insertCustomerReply,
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

export async function replyToTicket({ token, body }: ReplyToTicketInput) {
  if (!isTicketToken(token)) {
    throw new ActionError(LINK_CLOSED_MESSAGE);
  }
  try {
    await insertCustomerReply(hashTicketToken(token), body);
  } catch (error) {
    throw toReplyError(error) ?? error;
  }
}

/** Cached per request: the page and its metadata both ask. */
export const getTicketThread = cache(async (token: string) =>
  isTicketToken(token) ? await findTicketThread(hashTicketToken(token)) : null
);
