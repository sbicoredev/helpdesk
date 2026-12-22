/**
 * The Content-Security-Policy of every page, without nonces, per
 * https://nextjs.org/docs/app/guides/content-security-policy ("Without
 * Nonces"). A nonce-based policy would force every page to render
 * dynamically and turn off static optimization, which this app deliberately
 * keeps for its public pages.
 *
 * Tighten per project: drop 'unsafe-inline' for scripts by moving to nonces
 * (see the guide) or the experimental SRI mode, and list any third-party
 * origins (analytics, fonts) in the relevant directive.
 * `img-src` lists only the hosts of the OAuth providers' profile pictures
 * (Google, GitHub); uploaded avatars are same-origin (/api/avatars). Add a host
 * here when you enable another provider. A wildcard `https:` would let any
 * user-supplied picture URL load from, and so reveal the viewer to, any server.
 * There is deliberately no Supabase origin: the browser never calls it.
 *
 * `frameAncestors` lists the sites that may frame the page; none by default.
 * Only the embedded form has any, and the proxy sends that policy.
 *
 * next.config.ts imports this file, so it takes no `~` path aliases.
 */
export function contentSecurityPolicy(frameAncestors: readonly string[] = []) {
  const isDev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://*.googleusercontent.com https://avatars.githubusercontent.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors.join(" ") || "'none'"}`,
  ].join("; ");
}
