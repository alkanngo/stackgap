/** `verify:data`'s checks of the stored live set (SPEC 11.6). */
import { LIVE_REGIONS, type LiveRegion } from "../contract";
import type { Database } from "../db/client";
import { liveAds, liveWindow } from "../db/schema";
import { LIVE_CAP, WINDOW_DAYS, readLiveSet, type LiveRow } from "./live-set";

/** A row as one string, whatever order the database gives the keys of its JSON in. */
const canonical = ({ adId, locations, regions, workplace, copies }: LiveRow) =>
  JSON.stringify([
    adId,
    locations.map((l) => [l.city, l.region, l.country, l.area, l.url]),
    regions,
    workplace,
    copies,
  ]);

export type RegionCounts = Record<LiveRegion | "europe-outside-sweden", number>;

export function countRegions(rows: readonly Pick<LiveRow, "regions">[]): RegionCounts {
  const counts = Object.fromEntries(
    [...LIVE_REGIONS, "europe-outside-sweden" as const].map((region) => [region, 0]),
  ) as RegionCounts;
  for (const { regions } of rows) {
    for (const region of regions) counts[region]++;
    if (regions.includes("europe") && !regions.includes("sweden"))
      counts["europe-outside-sweden"]++;
  }
  return counts;
}

export async function storedLiveSet(db: Database) {
  const rows = (await db.select().from(liveAds)) as LiveRow[];
  const [window] = await db.select().from(liveWindow);
  return { rows, window: window ?? null };
}

export async function checkLiveSet(db: Database) {
  const violations: string[] = [];
  const { rows, window } = await storedLiveSet(db);
  const fresh = await readLiveSet(db);
  if (!window || !fresh) {
    violations.push("no live set");
    return { violations, rows, window, differing: rows.length };
  }
  const stored = new Set(rows.map(canonical));
  const computed = new Set(fresh.rows.map(canonical));
  const differing =
    [...computed].filter((row) => !stored.has(row)).length +
    [...stored].filter((row) => !computed.has(row)).length;
  if (differing) violations.push("live set differs from a fresh computation");
  if (
    window.days !== fresh.window.days ||
    window.since.toISOString() !== fresh.window.since ||
    window.until.toISOString() !== fresh.window.until
  ) {
    violations.push("live window differs from a fresh computation");
  }
  if (!(WINDOW_DAYS as readonly number[]).includes(window.days)) {
    violations.push("live window is not one of the allowed lengths");
  }
  if (rows.length > LIVE_CAP) violations.push(`more than ${LIVE_CAP} live ads`);
  if (window.ads !== rows.length) violations.push("live_window counts another number of ads");

  const now = countRegions(rows);
  const expected = countRegions(fresh.rows);
  for (const region of Object.keys(expected) as (keyof RegionCounts)[]) {
    if (now[region] !== expected[region]) violations.push(`wrong count for region ${region}`);
  }
  return { violations, rows, window, differing };
}
