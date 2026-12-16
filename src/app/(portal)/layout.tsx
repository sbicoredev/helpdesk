import { ThemeProvider } from "@wrksz/themes";

/**
 * The pages customers see: a company's request form and, later, their ticket.
 * No `cookies()`/`headers()` here, so nothing makes these pages depend on a
 * session; they have none. See `src/app/layout.tsx`.
 *
 * There is deliberately no `loading.tsx` above these routes. A Suspense
 * boundary starts the response before the page runs, so `notFound()` would
 * answer 200 with a "noindex" tag instead of 404.
 */
export default function PortalGroupLayout({
  children,
}: React.PropsWithChildren) {
  return (
    <html
      lang="en"
      style={{
        // @ts-expect-error
        "--font-sans": "var(--font-geist)",
        "--font-heading": "var(--font-montserrat)",
      }}
      suppressHydrationWarning
    >
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          disableTransitionOnChange
          enableSystem
        >
          <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center p-4">
            {children}
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
