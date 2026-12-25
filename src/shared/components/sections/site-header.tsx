"use client";

import Link from "next/link";

import { UserMenu } from "~/components/dashboard-sidebar/user-menu";
import { Logo } from "~/components/logo";
import { ThemeToggle } from "~/components/theme-toggle";
import { Button } from "~/components/ui/button";
import { UserAvatar } from "~/components/user-avatar";
import { siteConfig } from "~/configs/site-config";
import { AUTH_ROUTES } from "~/constants/auth";
import { useSessionUser } from "~/features/auth";

const SECTIONS = [
  { label: "Features", href: "#features" },
  { label: "How it's built", href: "#how-its-built" },
  { label: "Limits", href: "#limits" },
];

/**
 * Reads the session client-side (via /api/session) so the public pages that
 * render this header stay statically renderable.
 */
export const SiteHeader = () => {
  const { data: user } = useSessionUser();

  return (
    <header className="sticky top-0 z-50 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <Link href="/">
          <Logo />
        </Link>
        <nav aria-label="Sections" className="hidden gap-7 md:flex">
          {SECTIONS.map(({ label, href }) => (
            <a
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              href={href}
              key={href}
            >
              {label}
            </a>
          ))}
          {siteConfig.repositoryUrl ? (
            <a
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              href={siteConfig.repositoryUrl}
            >
              GitHub
            </a>
          ) : null}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <>
              <Button
                nativeButton={false}
                render={<Link href="/dashboard" />}
                size="sm"
              >
                Dashboard
              </Button>
              <UserMenu
                menuSide="bottom"
                trigger={
                  <Button
                    className="overflow-hidden rounded-full"
                    size="icon"
                    variant="ghost"
                  >
                    <UserAvatar alt={user.name} src={user.image} />
                  </Button>
                }
                user={user}
              />
            </>
          ) : (
            <>
              <Button
                nativeButton={false}
                render={<Link href={AUTH_ROUTES.signIn} />}
                size="sm"
                variant="ghost"
              >
                Sign in
              </Button>
              <Button
                className="max-sm:hidden"
                nativeButton={false}
                render={<Link href={AUTH_ROUTES.signUp} />}
                size="sm"
              >
                Sign up
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
