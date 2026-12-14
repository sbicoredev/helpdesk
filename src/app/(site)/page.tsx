import Link from "next/link";

import { SiteHeader } from "~/components/sections/site-header";
import { Button } from "~/components/ui/button";
import { siteConfig } from "~/configs/site-config";
import { AUTH_ROUTES } from "~/constants/auth";
import { getCurrentSession } from "~/server/auth/get-current-session";

export default async function HomePage() {
  const auth = await getCurrentSession();
  return (
    <div className="flex min-h-screen w-full flex-col bg-card">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 px-6 pb-24 text-center">
        <h1 className="text-5xl font-bold tracking-tight text-primary md:text-6xl">
          {siteConfig.name}
        </h1>
        <p className="text-lg text-muted-foreground md:text-xl">
          A support desk for several companies at once. Each company gets its
          own workspace and answers its customers by ticket.
        </p>
        <div className="flex items-center gap-2">
          {auth?.user ? (
            <Button
              nativeButton={false}
              render={<Link href="/dashboard" />}
              size="sm"
            >
              Go to dashboard
            </Button>
          ) : (
            <>
              <Button
                nativeButton={false}
                render={<Link href={AUTH_ROUTES.signUp} />}
                size="sm"
              >
                Sign up
              </Button>
              <Button
                nativeButton={false}
                render={<Link href={AUTH_ROUTES.signIn} />}
                size="sm"
                variant="outline"
              >
                Sign in
              </Button>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
