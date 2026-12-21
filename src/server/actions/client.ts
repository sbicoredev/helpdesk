import "server-only";

import { isAuthError } from "@supabase/supabase-js";
import { createSafeActionClient } from "next-safe-action";
import z from "zod";

import { ErrorMessage } from "~/constants/error-message";
import { serverEnv } from "~/env/server";
import { reportError } from "~/lib/error-reporter";

import { getCurrentMembership } from "../auth/get-current-membership";
import { getCurrentSession } from "../auth/get-current-session";
import { checkRateLimit } from "../rate-limit/check";
import { createUserRateLimit } from "../rate-limit/policies";
import { ActionError } from "./action-error";
import { toAuthMessage } from "./auth-error-message";
import { loggerMiddleware } from "./middleware/logger";
import {
  authRoutesRateLimitMiddleware,
  generalRateLimitMiddleware,
  ticketFileRateLimitMiddleware,
  ticketReplyRateLimitMiddleware,
  ticketSubmissionRateLimitMiddleware,
} from "./middleware/rate-limit";

// Base client: error handling, logging, metadata
export const publicAction = createSafeActionClient({
  handleServerError(e) {
    // Supabase Auth errors: only known codes get a specific message.
    if (isAuthError(e)) {
      const message = toAuthMessage(e.code);
      if (message) {
        return message;
      }
    }
    // Expected, user-safe errors (not found / forbidden / rate limited /
    // unauthorized) are raised as ActionError specifically so they pass
    // through here unmasked — see action-error.ts for why this matters.
    if (e instanceof ActionError) {
      return e.message;
    }
    reportError(e);
    return ErrorMessage.server.internal;
  },
  defineMetadataSchema() {
    return z.object({
      actionName: z.string(),
    });
  },
  // Change the default validation error shape
  defaultValidationErrorsShape: "flattened",
}).use(loggerMiddleware);

/** Action client with rate limit configured */
export const rateLimitedPublicAction = publicAction.use(
  generalRateLimitMiddleware
);

/** Action client for auth routes with rate limit configured */
export const authRoutesActionClient = publicAction.use(
  authRoutesRateLimitMiddleware
);

/** The public ticket form: no session, a strict limit per IP address. */
export const ticketSubmissionAction = rateLimitedPublicAction.use(
  ticketSubmissionRateLimitMiddleware
);

/** A customer's reply on a ticket page: no session, limited per IP and per link. */
export const ticketReplyAction = rateLimitedPublicAction.use(
  ticketReplyRateLimitMiddleware
);

/** A customer's files on a ticket page: no session, limited per IP and per link. */
export const ticketFileAction = rateLimitedPublicAction.use(
  ticketFileRateLimitMiddleware
);

/** Authenticated client: requires valid session */
export const authenticatedAction = publicAction.use(async ({ next }) => {
  const auth = await getCurrentSession();
  if (!auth) {
    throw new ActionError(ErrorMessage.auth.unauthorized);
  }
  return next({
    ctx: { user: auth.user, session: auth.session, claims: auth.claims },
  });
});

/** Authenticated client with rate limit: requires valid session */
export const rateLimitedAuthenticatedAction = authenticatedAction.use(
  async ({ next, metadata, ctx }) => {
    if (serverEnv.RATE_LIMIT_ENABLED) {
      const outcome = await checkRateLimit(
        createUserRateLimit(ctx.user.id),
        metadata.actionName
      );
      if (!outcome.ok) {
        throw new ActionError(ErrorMessage.rateLimit.tooManyRequest);
      }
    }
    return next();
  }
);

/**
 * Member client: a signed-in user who belongs to a company. `organizationId`
 * and `role` come from the database and are never read from the input.
 */
export const memberAction = rateLimitedAuthenticatedAction.use(
  async ({ next }) => {
    const membership = await getCurrentMembership();
    if (!membership) {
      throw new ActionError("Create or join a workspace first.");
    }
    return next({
      ctx: {
        organizationId: membership.organizationId,
        organizationName: membership.organizationName,
        role: membership.role,
      },
    });
  }
);
