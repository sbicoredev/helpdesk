import Link from "next/link";

import { Logo } from "~/components/logo";
import { ThemeProvider } from "~/components/theme-provider";
import { ThemeToggle } from "~/components/theme-toggle";
export default function AuthLayout({ children }: React.PropsWithChildren) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <div className="flex min-h-screen flex-col bg-muted">
            <header className="flex items-center justify-between p-4 sm:px-6">
              <Link href="/">
                <Logo />
              </Link>
              <ThemeToggle />
            </header>
            <main className="grid grow content-center justify-items-center pb-16">
              {children}
            </main>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
