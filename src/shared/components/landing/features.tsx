import { PenLineIcon } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

const Panel = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn("rounded-2xl bg-muted p-5 sm:p-8", className)}>
    {children}
  </div>
);

// The fields of the public request form, drawn but not usable.
const WidgetFigure = () => (
  <Panel className="space-y-4">
    <div className="space-y-3 rounded-xl border bg-background p-5 shadow-md">
      <p className="font-bold">Contact Demo Bike Shop</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {["Your name", "Email address", "Subject"].map((label) => (
          <div className="space-y-1 last:sm:col-span-2" key={label}>
            <p className="text-xs font-medium">{label}</p>
            <div aria-hidden="true" className="h-9 rounded-lg border" />
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <span className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          Send request
        </span>
      </div>
    </div>
    <pre className="overflow-x-auto rounded-xl border bg-background p-4 text-xs leading-relaxed">
      <code>{`<script src="https://your-helpdesk/widget.js"
  data-workspace="demo-bike-shop" defer></script>`}</code>
    </pre>
  </Panel>
);

// The default targets for a normal-priority ticket: 8 h and 3 days.
const CLOCK = [
  {
    title: "Request arrives",
    detail: "Both clocks start",
    running: true,
  },
  {
    title: "Agent replies after 45 minutes",
    detail: "First reply target of 8 h is met",
    running: true,
  },
  {
    title: "Ticket waits on the customer",
    detail: "Resolution clock is paused",
    running: false,
  },
  {
    title: "Customer answers",
    detail: "The clock carries on from where it stopped",
    running: true,
  },
];

const ClockFigure = () => (
  <Panel className="flex-1">
    <ol>
      {CLOCK.map((step, index) => (
        <li className="relative flex gap-4 pb-5 last:pb-0" key={step.title}>
          {index < CLOCK.length - 1 ? (
            <span
              aria-hidden="true"
              className={cn(
                "absolute start-[5px] top-4 bottom-0 border-s-2",
                step.running ? "border-primary" : "border-dashed border-input"
              )}
            />
          ) : null}
          <span
            aria-hidden="true"
            className={cn(
              "relative mt-1 size-3 shrink-0 rounded-full border-2",
              step.running
                ? "border-primary bg-primary"
                : "border-muted-foreground bg-background"
            )}
          />
          <div>
            <p className="text-sm font-semibold">{step.title}</p>
            <p className="text-sm text-muted-foreground">{step.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  </Panel>
);

const PresenceFigure = () => (
  <Panel className="flex flex-1 flex-col justify-center gap-3">
    <div className="mr-10 rounded-xl rounded-tl-sm border bg-background px-3.5 py-2.5">
      <p className="text-xs font-semibold">Noor Haddad</p>
      <p className="mt-1 text-sm">I can come on Thursday afternoon.</p>
    </div>
    <p className="flex items-start gap-2 rounded-lg border border-note-border bg-note px-4 py-3 text-sm">
      <PenLineIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        <strong className="font-semibold">Alex Agent is replying.</strong> Check
        with them before you send yours.
      </span>
    </p>
    <div className="rounded-xl border bg-background p-4 text-sm text-muted-foreground">
      Reply to Noor Haddad
      <div aria-hidden="true" className="h-16" />
    </div>
  </Panel>
);

// On a phone the sidebar is cropped off, so the numbers stay legible.
const SHOT_CLASS = "w-full max-sm:-ml-[25%] max-sm:w-[125%] max-sm:max-w-none";
const SHOT_SIZES = "(min-width: 1152px) 69rem, (min-width: 640px) 100vw, 125vw";
const SHOT_ALT =
  "The dashboard: open, waiting and unassigned counts above a chart of new and resolved tickets";

const Screenshot = () => (
  <div className="overflow-hidden rounded-2xl border shadow-window">
    <Image
      alt={SHOT_ALT}
      className={cn(SHOT_CLASS, "dark:hidden")}
      height={900}
      sizes={SHOT_SIZES}
      src="/landing/dashboard-light.png"
      width={1280}
    />
    <Image
      alt={SHOT_ALT}
      className={cn(SHOT_CLASS, "hidden dark:block")}
      height={900}
      sizes={SHOT_SIZES}
      src="/landing/dashboard-dark.png"
      width={1280}
    />
  </div>
);

export const Features = () => (
  <section
    aria-labelledby="features-heading"
    className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6"
    id="features"
  >
    <h2 className="mb-10 max-w-xl text-3xl lg:text-4xl" id="features-heading">
      What it does for a support team
    </h2>

    <div className="grid grid-cols-1 items-center gap-8 border-t py-14 lg:grid-cols-2 lg:gap-16">
      <div className="max-w-md space-y-3">
        <h3 className="text-2xl">Customers write in without signing up</h3>
        <div className="space-y-3 text-muted-foreground">
          <p>
            Each company gets a request page and a widget for its own site,
            limited to the domains it lists. The customer receives a private
            link by email and replies there.
          </p>
          <p>
            Links expire after 30 days, and an agent can revoke them at once.
          </p>
        </div>
      </div>
      <div className="min-w-0">
        <WidgetFigure />
      </div>
    </div>

    <div className="grid grid-cols-1 gap-x-12 gap-y-14 border-t py-14 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <div className="space-y-3">
          <h3 className="text-2xl">Targets that are fair to the team</h3>
          <p className="text-muted-foreground">
            Set first-reply and resolution targets per priority. While a ticket
            waits on the customer, the resolution clock stops. A missed target
            notifies the assignee, or the owner and admins when nobody has the
            ticket.
          </p>
        </div>
        <ClockFigure />
      </div>
      <div className="flex flex-col gap-6">
        <div className="space-y-3">
          <h3 className="text-2xl">Two agents, one answer</h3>
          <p className="text-muted-foreground">
            When a colleague starts replying to the ticket you have open, you
            see it before you send a second, different answer.
          </p>
        </div>
        <PresenceFigure />
      </div>
    </div>

    <div className="space-y-8 border-t pt-14">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-12">
        <h3 className="text-2xl">See what needs attention</h3>
        <p className="text-muted-foreground">
          The dashboard lists tickets closest to their target, the ones assigned
          to you, and what changed last, with charts of volume, priority and
          workload.
        </p>
      </div>
      <Screenshot />
    </div>
  </section>
);
