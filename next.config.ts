import type { NextConfig } from "next";

import { contentSecurityPolicy } from "./src/server/content-security-policy";
import "./src/shared/env/server";
import "./src/shared/env/client";

const config: NextConfig = {
  // Lets src/app/global-not-found.tsx render the 404 for unmatched URLs with
  // its own <html>/<body> (the root layout has none; see that file).
  experimental: {
    agentUpgrade: false,
    globalNotFound: true,
    // Avatar and ticket file uploads go through Server Actions, one file per
    // request: 4 MiB for a ticket file plus the multipart envelope. This is also
    // the request body limit of a Vercel function, so there is nothing to gain
    // from going higher.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  agentRules: false,
  output: "standalone",
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,
  images: { formats: ["image/avif", "image/webp"] },
  transpilePackages: ["@t3-oss/env-nextjs", "@t3-oss/env-core"],
  headers: async () => [
    // Framing is refused everywhere but under /embed/, where src/proxy.ts sends
    // the policy, with the sites that company allows. X-Frame-Options cannot
    // name sites, so it is left off there.
    {
      source: "/((?!embed/).*)",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy() },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ],
    },
    // Uploaded pictures may load and run nothing. This has to be set here: a
    // `headers()` entry replaces what a route handler sets, and for a repeated
    // key the later entry wins, so keep it after the general entries above.
    {
      source: "/api/avatars/:path*",
      headers: [
        {
          key: "Content-Security-Policy",
          value: "default-src 'none'; sandbox",
        },
      ],
    },
    // Uploaded files are untrusted bytes. They are only ever downloaded, and
    // this stops one that is opened anyway from loading or running anything. As
    // above, it has to be set here and kept after the general entries.
    {
      source: "/api/attachments/:path*",
      headers: [
        {
          key: "Content-Security-Policy",
          value: "default-src 'none'; sandbox",
        },
      ],
    },
    // The link in a ticket mail is a credential. It must not travel in a
    // Referer header, sit in a shared cache or be indexed. Keep it after the
    // general entries so its Referrer-Policy wins.
    {
      source: "/ticket/:token*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    },
  ],
};

export default config;
