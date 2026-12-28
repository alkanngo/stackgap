import type { MetadataRoute } from "next";
import { siteUrl } from "@/components/docs/site";

export const dynamic = "force-dynamic";

/** The standing pages. Ads and reports come and go, and are reached through these. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/jobs", "/trends", "/data", "/methods"].map((path) => ({
    url: new URL(path, siteUrl()).href,
  }));
}
