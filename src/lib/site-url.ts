/** The public origin of the site, for absolute addresses. */
const FALLBACK = "http://localhost:3000";

function configured(): URL | null {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  return value ? new URL(value) : null;
}

/**
 * For metadata exported as a constant: it must not read the request, or static pages would become
 * dynamic.
 */
export function metadataBase(): URL {
  return configured() ?? new URL(FALLBACK);
}

/**
 * For addresses a visitor reads: the configured origin, else the one this request came to. Only
 * call it from a page or route that is already rendered per request.
 */
export async function requestSiteUrl(): Promise<URL> {
  const set = configured();
  if (set) return set;
  const { headers } = await import("next/headers");
  const seen = await headers();
  const trusted = (name: string) => (process.env.TRUST_PROXY ? seen.get(name) : null);
  const host = trusted("x-forwarded-host") ?? seen.get("host");
  const scheme = trusted("x-forwarded-proto") === "https" ? "https" : "http";
  const url = `${scheme}://${host}`;
  return host && URL.canParse(url) ? new URL(url) : new URL(FALLBACK);
}
