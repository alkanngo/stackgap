import { randomUUID } from "node:crypto";

export const VISITOR_COOKIE = "sg_visitor";
const ONE_YEAR = 60 * 60 * 24 * 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Null unless the value is a uuid. For server components, pass `cookies().get(...)?.value`. */
export function parseVisitorId(value: string | null | undefined): string | null {
  return value && UUID.test(value) ? value.toLowerCase() : null;
}

export function visitorFromHeader(cookieHeader: string | null): string | null {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name, ...value] = part.trim().split("=");
    if (name === VISITOR_COOKIE) return parseVisitorId(value.join("="));
  }
  return null;
}

/** `Secure` only on https: WebKit drops a Secure cookie on http://localhost. */
export function isHttps(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwarded ? forwarded === "https" : new URL(request.url).protocol === "https:";
}

export function newVisitorCookie(request: Request): { id: string; header: string } {
  const id = randomUUID();
  const secure = isHttps(request) ? "; Secure" : "";
  return {
    id,
    header: `${VISITOR_COOKIE}=${id}; Path=/; Max-Age=${ONE_YEAR}; HttpOnly; SameSite=Lax${secure}`,
  };
}
