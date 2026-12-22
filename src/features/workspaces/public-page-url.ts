import { clientEnv } from "~/env/client";

/** Where a company's customers reach its help desk. */
export function publicPageUrl(slug: string) {
  return new URL(`/support/${slug}`, clientEnv.NEXT_PUBLIC_APP_URL).toString();
}

/** The tag that puts the request form on a company's own pages. */
export function widgetScriptTag(slug: string) {
  const src = new URL("/widget.js", clientEnv.NEXT_PUBLIC_APP_URL);
  return `<script src="${src}" data-workspace="${slug}" defer></script>`;
}
