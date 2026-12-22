import type { Metadata } from "next";

import { CloseOnEscape } from "~/features/portal";

import SupportPage, {
  generateMetadata as supportMetadata,
} from "../../support/[slug]/page";

type Props = { params: Promise<{ slug: string }> };

/**
 * The public form, for a frame on a company's own site. src/proxy.ts decides
 * which sites those are.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  return {
    ...(await supportMetadata(props)),
    robots: { index: false, follow: false },
  };
}

export default function EmbedPage(props: Props) {
  return (
    <>
      <CloseOnEscape />
      <SupportPage {...props} />
    </>
  );
}
