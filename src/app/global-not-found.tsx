import type { Metadata } from "next";

import { NotFoundView } from "~/components/not-found-view";
import { ThemeProvider } from "~/components/theme-provider";

import "../styles/globals.css";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * 404 for URLs that match no route. `src/app/layout.tsx` deliberately renders
 * no <html>/<body> (each route group owns its own), so Next has nothing to
 * wrap the plain `not-found.tsx` in and would emit a document without those
 * tags. This file bypasses the layouts and returns the full document itself.
 * Needs `experimental.globalNotFound` in next.config.ts.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <main>
            <NotFoundView />
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
