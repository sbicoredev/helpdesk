import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

const BEARER_PREFIX = "Bearer ";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Whether an Authorization header carries the job secret. Both sides are hashed
 * first so the comparison is over equal-length buffers and takes the same time
 * wherever they differ. With no secret configured nothing is accepted.
 */
export function isAuthorizedJob(
  authorization: string | null,
  secret: string | undefined
): boolean {
  if (!(secret && authorization?.startsWith(BEARER_PREFIX))) {
    return false;
  }
  return timingSafeEqual(
    digest(authorization.slice(BEARER_PREFIX.length)),
    digest(secret)
  );
}
