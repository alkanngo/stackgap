import type { Metadata } from "next";
import { metadataBase } from "@/lib/site-url";

export const SITE_NAME = "Stackgap";

export function pageMetadata(path: string, title: string, description: string): Metadata {
  return {
    metadataBase: metadataBase(),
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
