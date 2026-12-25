import { clientEnv } from "~/env/client";

export const siteConfig = {
  name: clientEnv.NEXT_PUBLIC_APP_NAME ?? "Helpdesk",
  url: clientEnv.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  locale: "en-US",
  language: "en-us",
  description:
    "An open-source support desk for several companies at once, with each company's data kept apart by Postgres row level security.",
  // The public repository, e.g. "https://github.com/you/helpdesk". While it is
  // empty, the landing page shows no source links.
  repositoryUrl: "" as string,
} as const;
