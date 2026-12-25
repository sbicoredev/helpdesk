import { siteConfig } from "~/configs/site-config";

const PATH = [
  {
    name: "Browser",
    detail:
      "Talks only to the app. No Supabase key reaches it, and the session stays in httpOnly cookies.",
  },
  {
    name: "Next.js server",
    detail:
      "Connects as a role with no table privileges, then switches to the signed-in user for each query.",
  },
  {
    name: "Postgres",
    detail:
      "Row level security decides which rows exist for that user. Anonymous writes go through narrow functions.",
  },
];

// Copied from supabase/migrations/20261216072955_tickets_security.sql.
const POLICY = `create policy tickets_select on app.tickets
  for select to authenticated
  using (organization_id = (select private.current_org_id()));`;

const DECISIONS = [
  {
    choice: "Shared tables, separated by row level security",
    why: "One schema to migrate, and isolation can be tested directly.",
    cost: "The app server is trusted: this guards against mistaken queries, not a compromised server.",
  },
  {
    choice: "Expiring links for customers, stored as hashes",
    why: "No password or second sign-in system to run.",
    cost: "Whoever holds a working link can act as the customer.",
  },
  {
    choice: "Outgoing mail queued in an outbox table",
    why: "A provider outage delays mail instead of losing it.",
    cost: "Delivery is at least once, so a crash can repeat a message.",
  },
  {
    choice: "Polling for presence and fresh data",
    why: "No socket server, and the browser stays off Supabase.",
    cost: "Updates lag by seconds, and every poll spends Redis commands.",
  },
];

const STACK = [
  "Next.js 16",
  "TypeScript",
  "Supabase",
  "Drizzle",
  "Upstash Redis",
  "Tailwind CSS 4",
  "shadcn/ui",
  "Vitest",
  "Playwright",
  "pgTAP",
];

const stackList = new Intl.ListFormat("en", { type: "conjunction" });

export const HowItsBuilt = () => (
  // `dark` gives this one section the dark tokens in either theme.
  <section
    aria-labelledby="built-heading"
    className="dark border-y bg-background py-20 text-foreground sm:py-24"
    id="how-its-built"
  >
    <div className="mx-auto w-full max-w-6xl space-y-16 px-4 sm:px-6">
      <div className="grid items-start gap-8 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div className="space-y-3">
          <h2 className="text-3xl lg:text-4xl" id="built-heading">
            How it&apos;s built
          </h2>
          <p className="text-lg text-muted-foreground">
            Several companies share one database. The database itself keeps them
            apart, so a forgotten filter in application code does not leak
            another company&apos;s tickets.
          </p>
        </div>
        <figure className="min-w-0 space-y-3">
          <pre className="overflow-x-auto rounded-xl border bg-card p-5 text-sm leading-relaxed">
            <code>{POLICY}</code>
          </pre>
          <figcaption className="text-sm text-muted-foreground">
            The policy on tickets, from the migrations. A revoked, expired or
            banned session has no organisation, so it reads nothing.
          </figcaption>
        </figure>
      </div>

      {/* One line through the three hops a request makes. */}
      <ol className="grid lg:grid-cols-3">
        {PATH.map((step) => (
          <li
            className="relative border-primary pb-8 last:pb-0 max-lg:border-s-2 max-lg:ps-6 lg:border-t-2 lg:pt-6 lg:pr-10 lg:pb-0"
            key={step.name}
          >
            <span
              aria-hidden="true"
              className="absolute top-1 size-3 rounded-full bg-primary max-lg:-start-[7px] lg:-top-[7px] lg:left-0"
            />
            <h3 className="text-base">{step.name}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{step.detail}</p>
          </li>
        ))}
      </ol>

      <div className="space-y-4">
        <h3 className="text-xl">Choices, and what they cost</h3>
        <dl className="divide-y border-y">
          {DECISIONS.map(({ choice, why, cost }) => (
            <div
              className="grid gap-x-16 gap-y-1 py-5 lg:grid-cols-[2fr_3fr]"
              key={choice}
            >
              <dt className="font-semibold">{choice}</dt>
              <dd className="space-y-1 text-sm">
                <p>{why}</p>
                <p className="text-muted-foreground">{cost}</p>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col gap-4 text-sm md:flex-row md:items-start md:justify-between">
        <p className="max-w-2xl text-muted-foreground">
          Built with {stackList.format(STACK)}.
        </p>
        {siteConfig.repositoryUrl ? (
          <a
            className="shrink-0 font-semibold text-primary underline-offset-4 hover:underline"
            href={siteConfig.repositoryUrl}
          >
            Read the source and docs
          </a>
        ) : null}
      </div>
    </div>
  </section>
);
