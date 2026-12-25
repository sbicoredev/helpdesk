import Link from "next/link";

import { Features } from "~/components/landing/features";
import { HowItsBuilt } from "~/components/landing/how-its-built";
import { TicketDemo } from "~/components/landing/ticket-demo";
import { SiteHeader } from "~/components/sections/site-header";
import { Button } from "~/components/ui/button";
import { siteConfig } from "~/configs/site-config";
import { AUTH_ROUTES } from "~/constants/auth";
import { getCurrentSession } from "~/server/auth/get-current-session";

export default async function HomePage() {
  const auth = await getCurrentSession();
  const primary = auth?.user
    ? { href: "/dashboard", label: "Go to dashboard" }
    : { href: AUTH_ROUTES.signUp, label: "Create a workspace" };
  const secondary = siteConfig.repositoryUrl
    ? { href: siteConfig.repositoryUrl, label: "View the source" }
    : { href: "#how-its-built", label: "See how it's built" };

  return (
    <div className="flex min-h-screen w-full flex-col">
      <SiteHeader />
      <main className="flex-1">
        <section className="relative px-4 pt-12 pb-20 text-center sm:px-6 sm:pt-16">
          {/* A flat field of colour for the product window to sit on. */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 -z-10 h-80 border-b bg-accent dark:bg-muted"
          />
          <div className="mx-auto max-w-5xl space-y-5">
            <h1 className="text-[clamp(2rem,5.6vw,3.75rem)] leading-[1.08] wrap-break-word">
              One helpdesk, many companies, and no one sees another&apos;s
              tickets
            </h1>
            <p className="mx-auto max-w-xl text-lg text-muted-foreground">
              {siteConfig.name} is an open-source ticketing app. Customers write
              in without an account, and your team answers.
            </p>
            <div className="flex flex-col justify-center gap-3 pt-1 sm:flex-row">
              <Button
                className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
                nativeButton={false}
                render={<Link href={primary.href} />}
                size="lg"
              >
                {primary.label}
              </Button>
              <Button
                className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
                nativeButton={false}
                render={<a href={secondary.href}>{secondary.label}</a>}
                size="lg"
                variant="outline"
              />
            </div>
          </div>
          <div className="mx-auto mt-10 max-w-5xl sm:mt-12">
            <TicketDemo />
          </div>
        </section>

        <Features />
        <HowItsBuilt />

        <section
          aria-labelledby="limits-heading"
          className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2"
          id="limits"
        >
          <div className="max-w-md space-y-3">
            <h2 className="text-3xl" id="limits-heading">
              What it doesn&apos;t do
            </h2>
            <p className="text-muted-foreground">
              It is a ticket desk, not a suite. Better to say so here than to
              let you find out after signing up.
            </p>
          </div>
          <ul className="divide-y border-y text-sm">
            {[
              "No live chat or incoming email",
              "No knowledge base or public API",
              "No billing or business-hours calendars",
              "No virus scanning of attachments",
              "One company per account",
            ].map((item) => (
              <li className="py-3" key={item}>
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="start-heading"
          className="border-t bg-accent px-4 py-20 text-center sm:px-6 dark:bg-muted"
        >
          <div className="mx-auto max-w-2xl space-y-5">
            <h2
              className="text-3xl wrap-break-word lg:text-4xl"
              id="start-heading"
            >
              Start with your own workspace
            </h2>
            <p className="text-lg text-muted-foreground">
              Create a company, invite your team and give customers its request
              page.
            </p>
            <Button
              className="h-auto min-h-11 max-w-full py-2 whitespace-normal"
              nativeButton={false}
              render={<Link href={primary.href} />}
              size="lg"
            >
              {primary.label}
            </Button>
          </div>
        </section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-muted-foreground sm:px-6">
          <p>{siteConfig.name} is free software under the MIT License.</p>
          <div className="flex gap-5">
            <Link className="hover:text-foreground" href={AUTH_ROUTES.signIn}>
              Sign in
            </Link>
            {siteConfig.repositoryUrl ? (
              <a
                className="hover:text-foreground"
                href={siteConfig.repositoryUrl}
              >
                GitHub
              </a>
            ) : null}
          </div>
        </div>
      </footer>
    </div>
  );
}
