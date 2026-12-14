"use client";

import Link from "next/link";

import { UserMenu } from "~/components/dashboard-sidebar/user-menu";
import { Logo } from "~/components/logo";
import { SiteThemeToggle } from "~/components/site-theme-toggle";
import { Button } from "~/components/ui/button";
import { UserAvatar } from "~/components/user-avatar";
import { AUTH_ROUTES } from "~/constants/auth";
import { useSessionUser } from "~/features/auth";

/**
 * Reads the session client-side (via /api/session) so the public pages that
 * render this header stay statically renderable.
 */
export const SiteHeader = () => {
  const { data: user } = useSessionUser();

  return (
    <header>
      <div className="sticky top-0 z-50 mx-auto flex w-full max-w-5xl items-center justify-between p-6 py-3">
        <Link className="flex h-10 items-center gap-1" href="/">
          <Logo />
        </Link>
        <div className="flex items-center gap-4">
          <SiteThemeToggle size="icon-sm" variant="link" />
          <Button
            nativeButton={false}
            render={<Link href={user ? "/dashboard" : AUTH_ROUTES.signIn} />}
            size="sm"
          >
            {user ? "Dashboard" : "Sign in"}
          </Button>
          {user ? (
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
          ) : null}
        </div>
      </div>
    </header>
  );
};
