import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TicketThread } from "~/features/portal/components/ticket-thread";
import { getTicketThread } from "~/features/portal/server/portal-service";

type Props = { params: Promise<{ token: string }> };

// A private link: no search engine should list it, and the headers in
// next.config.ts keep the token out of referrers and caches.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const thread = await getTicketThread((await params).token);
  return {
    title: thread ? `Ticket #${thread.number}` : "Not found",
    robots: { index: false, follow: false },
  };
}

export default async function TicketPage({ params }: Props) {
  const thread = await getTicketThread((await params).token);
  if (!thread) {
    notFound();
  }
  return <TicketThread thread={thread} />;
}
