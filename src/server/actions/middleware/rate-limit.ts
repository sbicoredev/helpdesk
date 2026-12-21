import { createHash } from "node:crypto";

import type { Ratelimit } from "@upstash/ratelimit";
import { createMiddleware } from "next-safe-action";

import { ErrorMessage } from "~/constants/error-message";
import { serverEnv } from "~/env/server";
import { getIP } from "~/server/get-ip";
import { checkRateLimit } from "~/server/rate-limit/check";
import {
  getAuthRoutesRateLimit,
  getGeneralRateLimit,
  getTicketFileIpRateLimit,
  getTicketFileLinkRateLimit,
  getTicketReplyIpRateLimit,
  getTicketReplyLinkRateLimit,
  getTicketSubmissionRateLimit,
} from "~/server/rate-limit/policies";

import { ActionError } from "../action-error";

export const generalRateLimitMiddleware = createMiddleware().define(
  async ({ next }) => {
    if (serverEnv.RATE_LIMIT_ENABLED) {
      const ip = await getIP();
      const outcome = await checkRateLimit(getGeneralRateLimit(), ip);
      if (!outcome.ok) {
        throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
      }
    }
    return await next();
  }
);

export const authRoutesRateLimitMiddleware = createMiddleware().define(
  async ({ next }) => {
    if (serverEnv.RATE_LIMIT_ENABLED) {
      const ip = await getIP();
      const outcome = await checkRateLimit(getAuthRoutesRateLimit(), ip);
      if (!outcome.ok) {
        throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
      }
    }
    return await next();
  }
);

export const ticketSubmissionRateLimitMiddleware = createMiddleware().define(
  async ({ next }) => {
    if (serverEnv.RATE_LIMIT_ENABLED) {
      const ip = await getIP();
      const outcome = await checkRateLimit(getTicketSubmissionRateLimit(), ip);
      if (!outcome.ok) {
        throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
      }
    }
    return await next();
  }
);

/**
 * What a customer does with a ticket link is limited per IP address and per
 * link. The link's key is a hash, so the token never reaches Redis. The
 * middleware runs before the input is validated: a missing or malformed token
 * has no link to count, and the action refuses it later. The token is read from
 * a plain object or from a FormData, which is how a file arrives.
 */
const linkRateLimitMiddleware = (
  getIpLimiter: () => Ratelimit,
  getLinkLimiter: () => Ratelimit
) =>
  createMiddleware().define(async ({ next, clientInput }) => {
    if (serverEnv.RATE_LIMIT_ENABLED) {
      const ip = await getIP();
      const byIp = await checkRateLimit(getIpLimiter(), ip);
      if (!byIp.ok) {
        throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
      }
      const token = tokenOf(clientInput);
      if (typeof token === "string") {
        const key = createHash("sha256").update(token, "utf8").digest("hex");
        const byLink = await checkRateLimit(getLinkLimiter(), `link:${key}`);
        if (!byLink.ok) {
          throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
        }
      }
    }
    return await next();
  });

const tokenOf = (clientInput: unknown) =>
  clientInput instanceof FormData
    ? clientInput.get("token")
    : (clientInput as { token?: unknown } | null)?.token;

/** Replies to a ticket. */
export const ticketReplyRateLimitMiddleware = linkRateLimitMiddleware(
  getTicketReplyIpRateLimit,
  getTicketReplyLinkRateLimit
);

/** Files sent from the customer pages: uploads, giving them up, attaching them. */
export const ticketFileRateLimitMiddleware = linkRateLimitMiddleware(
  getTicketFileIpRateLimit,
  getTicketFileLinkRateLimit
);
