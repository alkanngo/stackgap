import type { Metadata } from "next";

export const SITE_NAME = "Stackgap";

/** The public origin, for canonical and Open Graph URLs. */
export function siteUrl(): URL {
  return new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
}

export function pageMetadata(path: string, title: string, description: string): Metadata {
  return {
    metadataBase: siteUrl(),
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: `${title} · ${SITE_NAME}`,
      description,
      url: path,
      siteName: SITE_NAME,
      type: "website",
    },
  };
}
