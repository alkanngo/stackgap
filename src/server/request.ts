/** Whether `origin` is this site, as far as this request can tell. */
export function isSameOrigin(request: Request, origin: string): boolean {
  if (!URL.canParse(origin)) return false;
  const parsed = new URL(origin);
  const host =
    (process.env.TRUST_PROXY ? request.headers.get("x-forwarded-host") : null) ??
    request.headers.get("host") ??
    new URL(request.url).host;
  if (parsed.host === host) return true;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  return URL.canParse(site) && new URL(site).origin === parsed.origin;
}

/** True when the headers say that a page of this site sent the request. Not proof of anything. */
export function claimsFirstParty(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "same-origin") return true;
  const origin = request.headers.get("origin");
  return origin !== null && isSameOrigin(request, origin);
}

/**
 * The client address, only from a proxy we were told to trust: its own (last) entry in
 * x-forwarded-for. Without TRUST_PROXY every caller shares one address.
 */
export function clientAddress(request: Request): string {
  if (!process.env.TRUST_PROXY) return "direct";
  return request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "direct";
}
