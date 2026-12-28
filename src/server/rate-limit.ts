/**
 * Fixed-window rate limits in Postgres, so they hold across instances.
 *
 * - `api`: 60 requests a minute per address, for outside callers.
 * - `page`: 600 a minute for requests whose headers say they come from this site's own pages, so
 *   that normal browsing (several queries per view) is never blocked. Any non-browser client can
 *   forge those headers: this is a courtesy bucket, NOT a security boundary. 600 is still a bound.
 * - `report`: 10 new reports an hour per address, whatever the headers say.
 *
 * The stored key is an HMAC of the address with IP_HASH_SALT; the address is never stored.
 */
import { createHmac, randomBytes } from "node:crypto";
import { getSql } from "@/db/client";
import { claimsFirstParty, clientAddress } from "./request";

export const LIMITS = {
  api: { limit: 60, windowSeconds: 60 },
  page: { limit: 600, windowSeconds: 60 },
  report: { limit: 10, windowSeconds: 3600 },
} as const;

export type Bucket = keyof typeof LIMITS;
export type RateResult = { allowed: boolean; retryAfter: number };

const SWEEP_EVERY_MS = 60_000;
/** Longer than the longest window. */
const KEEP_MS = 2 * 3600 * 1000;
let lastSweep = 0;
/** Used when no salt is configured: limits then reset with the process. */
const fallbackSalt = randomBytes(32).toString("hex");

function keyFor(bucket: Bucket, address: string): string {
  const salt = process.env.IP_HASH_SALT || fallbackSalt;
  return `${bucket}:${createHmac("sha256", salt).update(address).digest("hex").slice(0, 32)}`;
}

export async function consume(
  bucket: Bucket,
  request: Request,
  now: number = Date.now(),
): Promise<RateResult> {
  const { limit, windowSeconds } = LIMITS[bucket];
  const windowMs = windowSeconds * 1000;
  const start = Math.floor(now / windowMs) * windowMs;
  const key = keyFor(bucket, clientAddress(request));
  const sql = getSql();
  if (now - lastSweep >= SWEEP_EVERY_MS) {
    lastSweep = now;
    const before = new Date(now - KEEP_MS).toISOString();
    await sql`delete from rate_buckets where window_start < ${before}::text::timestamptz`;
  }
  const [row] = await sql<{ count: number }[]>`
    insert into rate_buckets (key, window_start, count)
    values (${key}, ${new Date(start).toISOString()}::text::timestamptz, 1)
    on conflict (key, window_start) do update set count = rate_buckets.count + 1
    returning count`;
  return {
    allowed: (row?.count ?? 1) <= limit,
    retryAfter: Math.max(1, Math.ceil((start + windowMs - now) / 1000)),
  };
}

export function consumeRequest(request: Request): Promise<RateResult> {
  return consume(claimsFirstParty(request) ? "page" : "api", request);
}
