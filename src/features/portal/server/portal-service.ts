import "server-only";

import { cache } from "react";

import { ActionError } from "~/server/actions/action-error";

import type {
  RenewTicketLinkInput,
  ReplyToTicketInput,
  SubmitTicketInput,
} from "../schemas";
import { hashTicketToken, isTicketToken } from "../ticket-token";
import { isNoSuchLink, toRenewLinkError } from "./renew-link-error";
import { LINK_CLOSED_MESSAGE, toReplyError } from "./reply-error";
import {
  findPublicWorkspace,
  findTicketThread,
  findUnusableLinkCompany,
  insertCustomerReply,
  insertLinkRenewal,
  insertTicket,
} from "./repository";
import { toSubmitTicketError } from "./submit-ticket-error";

/** Cached per request: a page and its metadata both ask. */
export const getPublicWorkspace = cache(findPublicWorkspace);

/**
 * Files a ticket. Returns the token of an upload link, good for a few minutes,
 * when files are to follow; null otherwise.
 */
export async function submitTicket(input: SubmitTicketInput) {
  try {
    return await insertTicket(input);
  } catch (error) {
    throw toSubmitTicketError(error) ?? error;
  }
}

export async function replyToTicket({
  token,
  body,
  attachmentIds,
}: ReplyToTicketInput) {
  if (!isTicketToken(token)) {
    throw new ActionError(LINK_CLOSED_MESSAGE);
  }
  try {
    await insertCustomerReply(hashTicketToken(token), body, attachmentIds);
  } catch (error) {
    throw toReplyError(error) ?? error;
  }
}

/**
 * Asks for a new link to the ticket behind an old one that no longer works.
 * Returns whether a mail was queued. A link that works, or that nobody made,
 * queues nothing and is not told apart from one that did: the caller answers
 * both the same way.
 */
export async function renewTicketLink({ token }: RenewTicketLinkInput) {
  if (!isTicketToken(token)) {
    return false;
  }
  try {
    await insertLinkRenewal(hashTicketToken(token));
    return true;
  } catch (error) {
    if (isNoSuchLink(error)) {
      return false;
    }
    throw toRenewLinkError(error) ?? error;
  }
}

/** Cached per request: the page and its metadata both ask. */
export const getUnusableLinkCompany = cache(async (token: string) =>
  isTicketToken(token)
    ? await findUnusableLinkCompany(hashTicketToken(token))
    : null
);

/** Cached per request: the page and its metadata both ask. */
export const getTicketThread = cache(async (token: string) =>
  isTicketToken(token) ? await findTicketThread(hashTicketToken(token)) : null
);
