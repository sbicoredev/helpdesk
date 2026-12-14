import "server-only";

import type { Metadata } from "next";

import { siteConfig } from "~/configs/site-config";

type Props = {
  title?: string;
  description?: string;
  image?: string;
  video?: string;
  canonicalUrl?: string;
} & Metadata;

export function constructMetadata({
  title = siteConfig.name,
  description = siteConfig.description,
  video,
  canonicalUrl,
  ...rest
}: Props): Metadata {
  return {
    title: { default: title, template: `%s - ${title}` },
    description,
    icons: {
      icon: [
        { url: "/favicon.ico", type: "image/x-icon", sizes: "32x32" },
        { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      ],
      apple: { url: "/apple-icon.png", type: "image/png", sizes: "180x180" },
    },
    metadataBase: new URL(siteConfig.url),
    alternates: {
      // types: {
      //   "application/rss+xml": `${siteConfig.url}/rss.xml`,
      // },
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      title: title ?? undefined,
      description: description ?? undefined,
      siteName: siteConfig.name,
      url: siteConfig.url,
      ...(video && { videos: video }),
      ...rest.openGraph,
    },
    twitter: {
      title: title ?? undefined,
      description: description ?? undefined,
      card: "summary",
      ...(video && { player: video }),
      ...rest.twitter,
    },
    ...rest,
  };
}
