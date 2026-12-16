import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TicketForm } from "~/features/portal";
import { getPublicWorkspace } from "~/features/portal/server/portal-service";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const workspace = await getPublicWorkspace((await params).slug);
  return { title: workspace ? `Contact ${workspace.name}` : "Not found" };
}

export default async function SupportPage({ params }: Props) {
  const { slug } = await params;
  const workspace = await getPublicWorkspace(slug);
  if (!workspace) {
    notFound();
  }
  return <TicketForm slug={slug} workspaceName={workspace.name} />;
}
