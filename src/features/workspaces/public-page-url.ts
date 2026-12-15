import { clientEnv } from "~/env/client";

/** Where a company's customers reach its help desk. */
export function publicPageUrl(slug: string) {
  return new URL(`/support/${slug}`, clientEnv.NEXT_PUBLIC_APP_URL).toString();
}
