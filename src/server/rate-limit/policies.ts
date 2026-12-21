import "server-only";

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

import { serverEnv } from "~/env/server";

export const redis = Redis.fromEnv();

// The limiters are built lazily, on first use, rather than at import time.
// `next build` (and the Docker build) runs with SKIP_ENV_VALIDATION=1, where
// t3-env does not apply schema defaults, so reading RATE_LIMIT_* while a
// module loads would hand `slidingWindow` an `undefined s` window and crash
// page-data collection.
let general: Ratelimit | undefined;
let background: Ratelimit | undefined;
let api: Ratelimit | undefined;
let authRoutes: Ratelimit | undefined;
let otp: Ratelimit | undefined;
let otpDaily: Ratelimit | undefined;
let passwordAttempts: Ratelimit | undefined;
let ticketSubmissions: Ratelimit | undefined;
let ticketRepliesByIp: Ratelimit | undefined;
let ticketRepliesByLink: Ratelimit | undefined;
let ticketFilesByIp: Ratelimit | undefined;
let ticketFilesByLink: Ratelimit | undefined;
let presence: Ratelimit | undefined;

// General API rate limit
export function getGeneralRateLimit(): Ratelimit {
  general ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      serverEnv.RATE_LIMIT_MAX,
      `${serverEnv.RATE_LIMIT_TTL} s`
    ),
    analytics: true,
    prefix: "@ratelimit/general",
  });
  return general;
}

// Router prefetches and Server Action calls: counted, but with more headroom
// than page loads (see request-kind.ts for why they are not exempt).
export function getBackgroundRateLimit(): Ratelimit {
  background ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      serverEnv.BACKGROUND_RATE_LIMIT_MAX,
      `${serverEnv.RATE_LIMIT_TTL} s`
    ),
    prefix: "@ratelimit/background",
  });
  return background;
}

// /api/session and /api/avatars/*, which the proxy does not cover. Used with
// an `ip:` identifier and, once signed in, a `user:` identifier.
export function getApiRateLimit(): Ratelimit {
  api ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      serverEnv.API_RATE_LIMIT_MAX,
      `${serverEnv.RATE_LIMIT_TTL} s`
    ),
    prefix: "@ratelimit/api",
  });
  return api;
}

// Stricter for auth endpoints
export function getAuthRoutesRateLimit(): Ratelimit {
  authRoutes ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      serverEnv.AUTH_RATE_LIMIT_MAX,
      `${serverEnv.AUTH_RATE_LIMIT_TTL} s`
    ),
    analytics: true,
    prefix: "@ratelimit/auth",
  });
  return authRoutes;
}

// One-time code checks, keyed by email address (see otp.ts). A 6 digit code has
// a million values, so besides the short burst limit there is a daily cap that
// stops slow, sustained guessing.
export const OTP_ATTEMPTS_PER_WINDOW = { max: 5, window: "300 s" } as const;
export const OTP_ATTEMPTS_PER_DAY = { max: 20, window: "24 h" } as const;

export function getOtpRateLimit(): Ratelimit {
  otp ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      OTP_ATTEMPTS_PER_WINDOW.max,
      OTP_ATTEMPTS_PER_WINDOW.window
    ),
    prefix: "@ratelimit/otp",
  });
  return otp;
}

export function getOtpDailyRateLimit(): Ratelimit {
  otpDaily ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      OTP_ATTEMPTS_PER_DAY.max,
      OTP_ATTEMPTS_PER_DAY.window
    ),
    prefix: "@ratelimit/otp-daily",
  });
  return otpDaily;
}

// Password guesses made from inside a session (change password, delete
// account), keyed by user id. Supabase limits sign-ins per IP only.
export function getPasswordAttemptRateLimit(): Ratelimit {
  passwordAttempts ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "900 s"),
    prefix: "@ratelimit/password",
  });
  return passwordAttempts;
}

// The public ticket form, keyed by IP address. It is open to anyone and every
// accepted request is stored and may send mail, so it is much stricter than the
// general limit.
export const TICKET_SUBMISSIONS_PER_WINDOW = {
  max: 5,
  window: "600 s",
} as const;

export function getTicketSubmissionRateLimit(): Ratelimit {
  ticketSubmissions ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      TICKET_SUBMISSIONS_PER_WINDOW.max,
      TICKET_SUBMISSIONS_PER_WINDOW.window
    ),
    prefix: "@ratelimit/ticket-submission",
  });
  return ticketSubmissions;
}

// Customer replies on a ticket page. Two limiters because the two abuses
// differ: one address writing to many tickets, and many addresses (or a leaked
// link) writing to one ticket.
export const TICKET_REPLIES_PER_IP = { max: 30, window: "600 s" } as const;
export const TICKET_REPLIES_PER_LINK = { max: 10, window: "600 s" } as const;

export function getTicketReplyIpRateLimit(): Ratelimit {
  ticketRepliesByIp ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      TICKET_REPLIES_PER_IP.max,
      TICKET_REPLIES_PER_IP.window
    ),
    prefix: "@ratelimit/ticket-reply-ip",
  });
  return ticketRepliesByIp;
}

export function getTicketReplyLinkRateLimit(): Ratelimit {
  ticketRepliesByLink ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      TICKET_REPLIES_PER_LINK.max,
      TICKET_REPLIES_PER_LINK.window
    ),
    prefix: "@ratelimit/ticket-reply-link",
  });
  return ticketRepliesByLink;
}

// Files sent from the customer pages: each upload costs a Storage write of up to
// 4 MB. Uploads, discards and the attach call are counted together, so a link
// has room for about five messages of three files in ten minutes, fewer than the
// reply limit would allow.
export const TICKET_FILES_PER_IP = { max: 30, window: "600 s" } as const;
export const TICKET_FILES_PER_LINK = { max: 15, window: "600 s" } as const;

export function getTicketFileIpRateLimit(): Ratelimit {
  ticketFilesByIp ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      TICKET_FILES_PER_IP.max,
      TICKET_FILES_PER_IP.window
    ),
    prefix: "@ratelimit/ticket-file-ip",
  });
  return ticketFilesByIp;
}

export function getTicketFileLinkRateLimit(): Ratelimit {
  ticketFilesByLink ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      TICKET_FILES_PER_LINK.max,
      TICKET_FILES_PER_LINK.window
    ),
    prefix: "@ratelimit/ticket-file-link",
  });
  return ticketFilesByLink;
}

// Open tickets tell the server they are still being looked at every ten
// seconds, so one visible tab makes six calls a minute. The limit is per member
// and leaves room for several tabs and for the extra call that follows a change
// of focus or of what is being typed; it is there to stop a script, not people.
export const PRESENCE_REQUESTS_PER_USER = { max: 60, window: "60 s" } as const;

export function getPresenceRateLimit(): Ratelimit {
  presence ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      PRESENCE_REQUESTS_PER_USER.max,
      PRESENCE_REQUESTS_PER_USER.window
    ),
    prefix: "@ratelimit/presence",
  });
  return presence;
}

// Optional: Per-user (after auth)
export function createUserRateLimit(userId: string) {
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      serverEnv.RATE_LIMIT_MAX,
      `${serverEnv.RATE_LIMIT_TTL} s`
    ),
    prefix: `@ratelimit/user/${userId}`,
  });
}
