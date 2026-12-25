import type { Metadata } from "next";

import { Container } from "~/components/container";
import { PageHeader } from "~/components/page-header";
import { Notifications } from "~/features/notification";
import { requireSession } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Notifications | Dashboard",
};

export default async function NotificationsPage() {
  await requireSession();
  return (
    <Container className="space-y-4" variant="narrow">
      <PageHeader
        description="Replies, assignments and missed targets."
        title="Notifications"
      />
      <div className="rounded-xl border bg-card">
        <Notifications />
      </div>
    </Container>
  );
}
