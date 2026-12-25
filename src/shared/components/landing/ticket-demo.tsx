"use client";

import { LockIcon } from "lucide-react";
import { useState } from "react";

import { Initials } from "~/features/tickets/components/initials";
import { PriorityLabel } from "~/features/tickets/components/priority-label";
import { StatusBadge } from "~/features/tickets/components/status-badge";
import { cn } from "~/lib/utils";

type Viewer = "team" | "customer";

const VIEWS: Record<Viewer, { label: string; path: string; caption: string }> =
  {
    team: {
      label: "Your team",
      path: "/dashboard/tickets/19",
      caption: "Agents work from one queue, with notes only they can read.",
    },
    customer: {
      label: "The customer",
      path: "/ticket/their-private-link",
      caption:
        "Same ticket, no account. The database function behind this page never returns private notes.",
    },
  };

// The demo company that `pnpm db:seed` creates.
const QUEUE = [
  { number: 20, subject: "Battery will not charge", from: "Lee Moreau" },
  {
    number: 19,
    subject: "Brake squeals after the service",
    from: "Noor Haddad",
  },
  {
    number: 17,
    subject: "Saddle arrived in the wrong colour",
    from: "Sam Okafor",
  },
];

const MESSAGES = [
  {
    from: "customer",
    name: "Noor Haddad",
    time: "09:02",
    body: "The rear brake has been squealing since I picked the bike up.",
  },
  {
    from: "note",
    name: "Alex Agent",
    time: "09:32",
    body: "Pads were replaced on this visit. Check the rotor for oil.",
  },
  {
    from: "agent",
    name: "Alex Agent",
    time: "09:42",
    body: "That should not happen. Can you bring it in this week? No charge.",
  },
  {
    from: "customer",
    name: "Noor Haddad",
    time: "12:22",
    body: "I can come on Thursday afternoon.",
  },
] as const;

const Thread = ({ viewer }: { viewer: Viewer }) => (
  <ul className="flex flex-col">
    {MESSAGES.map((message) => {
      const isNote = message.from === "note";
      // On the reader's side of the desk, their own words sit on the right.
      const isMine =
        viewer === "team"
          ? message.from !== "customer"
          : message.from === "customer";
      const hidden = isNote && viewer === "customer";
      return (
        <li
          aria-hidden={hidden}
          className={cn(
            "grid transition-[grid-template-rows,opacity,padding] duration-500 ease-out motion-reduce:transition-none",
            hidden ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] pt-3"
          )}
          key={message.time}
        >
          <div
            className={cn(
              "flex min-h-0 overflow-hidden",
              isMine && "justify-end"
            )}
          >
            <div
              className={cn(
                "max-w-[88%] rounded-xl border px-3.5 py-2.5 text-left",
                isMine ? "rounded-tr-sm bg-accent" : "rounded-tl-sm bg-card",
                isNote && "border-dashed border-note-border bg-note"
              )}
            >
              <div className="flex items-center gap-2 text-xs">
                {isNote ? (
                  <LockIcon
                    aria-hidden="true"
                    className="size-3 text-note-foreground"
                  />
                ) : null}
                <span className="font-semibold">
                  {isNote ? "Private note" : message.name}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {message.time}
                </span>
              </div>
              <p className="mt-1 text-sm">{message.body}</p>
            </div>
          </div>
        </li>
      );
    })}
  </ul>
);

/**
 * The hero: one ticket seen from both sides. It is static sample data, drawn
 * with the same pieces the dashboard uses.
 */
export const TicketDemo = () => {
  const [viewer, setViewer] = useState<Viewer>("team");
  const isTeam = viewer === "team";

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border bg-background text-left shadow-window">
        <div className="flex items-center justify-center gap-3 border-b bg-muted p-2 sm:justify-between">
          <div
            aria-label="See the ticket as"
            className="inline-flex gap-1 rounded-xl border bg-background p-1"
            role="group"
          >
            {(Object.keys(VIEWS) as Viewer[]).map((key) => (
              <button
                aria-pressed={viewer === key}
                className={cn(
                  "rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  viewer === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
                key={key}
                onClick={() => setViewer(key)}
                type="button"
              >
                {VIEWS[key].label}
              </button>
            ))}
          </div>
          <span className="min-w-0 truncate rounded-md border bg-background px-6 py-1 text-xs text-muted-foreground max-sm:hidden">
            {VIEWS[viewer].path}
          </span>
          {/* Balances the switch, so the address sits in the middle. */}
          <span aria-hidden="true" className="w-56 max-md:hidden" />
        </div>

        <div className="flex min-h-[27rem]">
          {isTeam ? (
            <ul className="w-60 shrink-0 border-e max-lg:hidden">
              {QUEUE.map((ticket) => (
                <li
                  className={cn(
                    "flex gap-2.5 border-b px-3 py-3",
                    ticket.number === 19 && "bg-accent"
                  )}
                  key={ticket.number}
                >
                  <Initials name={ticket.from} />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">
                      {ticket.from}
                    </p>
                    <p className="truncate text-sm font-semibold">
                      {ticket.subject}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          <div
            className={cn(
              "min-w-0 flex-1 p-4 sm:p-5",
              !isTeam && "mx-auto max-w-xl"
            )}
          >
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div>
                <p className="font-bold">#19 Brake squeals after the service</p>
                <p className="text-xs text-muted-foreground">
                  {isTeam
                    ? "From Noor Haddad"
                    : "Your request to Demo Bike Shop"}
                </p>
              </div>
              <StatusBadge status="open" />
            </div>
            <Thread viewer={viewer} />
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm text-muted-foreground">
              <span>{isTeam ? "Reply to Noor Haddad" : "Your reply"}</span>
              <span className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
                Send reply
              </span>
            </div>
          </div>

          {isTeam ? (
            <dl className="w-52 shrink-0 space-y-4 border-s p-4 text-sm max-md:hidden">
              <div>
                <dt className="text-xs text-muted-foreground">Assigned to</dt>
                <dd className="font-medium">Alex Agent</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Priority</dt>
                <dd>
                  <PriorityLabel priority="high" />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">First reply</dt>
                <dd className="font-medium text-success">Met</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Resolution</dt>
                <dd className="font-medium tabular-nums">18 h 58 min left</dd>
              </div>
            </dl>
          ) : null}
        </div>
      </div>
      <p
        aria-live="polite"
        className="min-h-10 text-center text-sm text-muted-foreground sm:min-h-5"
      >
        {VIEWS[viewer].caption}
      </p>
    </div>
  );
};
