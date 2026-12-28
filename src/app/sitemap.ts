import type { MetadataRoute } from "next";
import { requestSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

/** The standing pages. Ads and reports come and go, and are reached through these. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await requestSiteUrl();
  return ["/", "/jobs", "/trends", "/data", "/methods"].map((path) => ({
    url: new URL(path, origin).href,
  }));
}
