import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TicketLinkRenewal } from "~/features/portal/components/ticket-link-renewal";
import { TicketReplyForm } from "~/features/portal/components/ticket-reply-form";
import { TicketThread } from "~/features/portal/components/ticket-thread";
import {
  getTicketThread,
  getUnusableLinkCompany,
} from "~/features/portal/server/portal-service";

type Props = { params: Promise<{ token: string }> };

// A private link: no search engine should list it, and the headers in
// next.config.ts keep the token out of referrers and caches.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const thread = await getTicketThread(token);
  let title = "Not found";
  if (thread) {
    title = `Ticket #${thread.number}`;
  } else if (await getUnusableLinkCompany(token)) {
    title = "Link expired";
  }
  return { title, robots: { index: false, follow: false } };
}

export default async function TicketPage({ params }: Props) {
  const { token } = await params;
  const thread = await getTicketThread(token);
  if (thread) {
    return (
      <div className="flex flex-col gap-4">
        <TicketThread thread={thread} token={token} />
        <TicketReplyForm status={thread.status} token={token} />
      </div>
    );
  }
  // A link that existed offers a new one; any other answers like a missing page.
  const company = await getUnusableLinkCompany(token);
  if (!company) {
    notFound();
  }
  return <TicketLinkRenewal company={company} token={token} />;
}
