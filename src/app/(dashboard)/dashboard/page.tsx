import type { Metadata } from "next";

import { Container } from "~/components/container";
import { requireSession } from "~/server/auth/guards";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  await requireSession();
  return (
    <Container>
      <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
    </Container>
  );
}
