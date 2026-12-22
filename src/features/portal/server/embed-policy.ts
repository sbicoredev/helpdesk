import "server-only";

import { contentSecurityPolicy } from "~/server/content-security-policy";

import { findFrameOrigins } from "./repository";

// next.config.ts matches paths without regard to case, so every spelling of
// /embed/ is left without a policy there and needs one from here.
const UNDER_EMBED = /^\/embed\//iu;
const EMBEDDED_FORM = /^\/embed\/([a-z0-9-]+)$/u;

/**
 * The policy of a response under /embed/, or null for any other path. Only the
 * form of a company names sites that may frame it; everything else there, such
 * as a 404, allows none.
 */
export async function embedContentSecurityPolicy(pathname: string) {
  if (!UNDER_EMBED.test(pathname)) {
    return null;
  }
  const slug = EMBEDDED_FORM.exec(pathname)?.[1];
  return contentSecurityPolicy(slug ? await findFrameOrigins(slug) : []);
}
