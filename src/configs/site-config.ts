import { clientEnv } from "~/env/client";

export const siteConfig = {
  name: clientEnv.NEXT_PUBLIC_APP_NAME ?? "Helpdesk",
  url: clientEnv.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  locale: "en-US",
  language: "en-us",
  description: "A multi-company helpdesk",
} as const;
