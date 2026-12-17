import { createHash } from "node:crypto";

import { createMiddleware } from "next-safe-action";

import { ErrorMessage } from "~/constants/error-message";
import { serverEnv } from "~/env/server";
import { getIP } from "~/server/get-ip";
import { checkRateLimit } from "~/server/rate-limit/check";
import {
  getAuthRoutesRateLimit,
  getGeneralRateLimit,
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
 * Replies to a ticket are limited per IP address and per link. The link's key
 * is a hash, so the token never reaches Redis. The middleware runs before the
 * input is validated: a missing or malformed token has no link to count, and
 * the action refuses it later.
 */
export const ticketReplyRateLimitMiddleware = createMiddleware().define(
  async ({ next, clientInput }) => {
    if (serverEnv.RATE_LIMIT_ENABLED) {
      const ip = await getIP();
      const byIp = await checkRateLimit(getTicketReplyIpRateLimit(), ip);
      if (!byIp.ok) {
        throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
      }
      const token = (clientInput as { token?: unknown } | null)?.token;
      if (typeof token === "string") {
        const key = createHash("sha256").update(token, "utf8").digest("hex");
        const byLink = await checkRateLimit(
          getTicketReplyLinkRateLimit(),
          `link:${key}`
        );
        if (!byLink.ok) {
          throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
        }
      }
    }
    return await next();
  }
);
