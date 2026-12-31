/**
 * The live set (SPEC 11.2): exactly the ads the site shows. It is computed from the open ads and
 * rebuilt in one transaction at the end of every ingest. The window is measured back from the
 * newest finished ingest, never from the clock, so that the same data gives the same set.
 */
import { and, desc, eq, gte, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import type { LiveLocation, LiveRegion, LiveWindow, Workplace } from "../contract";
import type { Database } from "../db/client";
import { ads, ingestRuns, liveAds, liveWindow } from "../db/schema";
import { SOLE_TRADER } from "./sole-trader";

/** The window in days, then shortened by whole weeks until the merged ads fit under the cap. */
export const WINDOW_DAYS = [45, 38, 31, 24, 17, 10] as const;
export const LIVE_CAP = 8000;

const DAY = 24 * 3600_000;
const CHUNK = 1000;

/** What the computation reads of an open ad. */
export interface OpenAd {
  id: string;
  title: string;
  company: string;
  url: string;
  workplace: Workplace;
  publishedAt: Date | null;
  locations: Omit<LiveLocation, "url">[];
}

export interface LiveRow {
  adId: string;
  locations: LiveLocation[];
  regions: LiveRegion[];
  workplace: Workplace;
  copies: number;
}

export interface LiveSet {
  window: LiveWindow;
  rows: LiveRow[];
}

const fold = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** Two locations are one place when country and city agree, or without a city, the region. */
function placeKey({ city, region, country, area }: Omit<LiveLocation, "url">): string {
  return `${country ?? area ?? ""}|${fold(city ?? region ?? "")}`;
}

/** An ad with no stated place stands in a place of its own, "unknown". */
const placesOf = (ad: OpenAd) =>
  ad.locations.length ? ad.locations.map(placeKey) : [placeKey(NOWHERE)];

const NOWHERE = { city: null, region: null, country: null, area: null };

function regionsOf(locations: readonly LiveLocation[], workplace: Workplace): LiveRegion[] {
  const found = new Set<LiveRegion>();
  for (const { area, country } of locations) {
    if (area) found.add(area);
    if (country === "SE") found.add("sweden");
  }
  if (found.size === 0) found.add("unknown");
  if (workplace === "remote") found.add("remote");
  return [...found].sort();
}

/**
 * Ads with one company and title in different places are one ad. Taken newest first, each joins
 * the first group that does not hold its place yet, so that the k-th opening of one place meets
 * the k-th opening of the others, and two openings in one place stay two ads.
 */
export function mergeAds(open: readonly OpenAd[]): LiveRow[] {
  const newest = [...open].sort(
    (a, b) =>
      (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) || (a.id < b.id ? -1 : 1),
  );
  const byName = new Map<string, { ads: OpenAd[]; places: Set<string> }[]>();
  const groups: OpenAd[][] = [];
  for (const ad of newest) {
    // Two sole traders are two employers, though they are stored under one label.
    const employer = ad.company === SOLE_TRADER ? ad.id : fold(ad.company);
    const name = `${employer}\n${fold(ad.title)}`;
    const places = placesOf(ad);
    const candidates = byName.get(name) ?? [];
    let group = candidates.find((g) => places.every((place) => !g.places.has(place)));
    if (!group) {
      group = { ads: [], places: new Set() };
      candidates.push(group);
      byName.set(name, candidates);
      groups.push(group.ads);
    }
    group.ads.push(ad);
    for (const place of places) group.places.add(place);
  }
  return groups.map((group) => {
    const head = group[0]!;
    const seen = new Set<string>();
    const locations: LiveLocation[] = [];
    for (const ad of group) {
      for (const { city, region, country, area } of ad.locations) {
        const key = placeKey({ city, region, country, area });
        if (seen.has(key)) continue;
        seen.add(key);
        locations.push({ city, region, country, area, url: ad.url });
      }
    }
    const workplace = group.some((ad) => ad.workplace === "remote") ? "remote" : head.workplace;
    return {
      adId: head.id,
      locations,
      regions: regionsOf(locations, workplace),
      workplace,
      copies: group.length,
    };
  });
}

/** The live set of `open` ads as of `until`. Ads without a publication date are left out. */
export function computeLiveSet(open: readonly OpenAd[], until: Date, cap = LIVE_CAP): LiveSet {
  let days: number = WINDOW_DAYS[0];
  let rows: LiveRow[] = [];
  for (days of WINDOW_DAYS) {
    const since = until.getTime() - days * DAY;
    rows = mergeAds(
      open.filter((ad) => {
        const at = ad.publishedAt?.getTime();
        return at !== undefined && at >= since && at <= until.getTime();
      }),
    );
    if (rows.length <= cap) break;
  }
  const since = new Date(until.getTime() - days * DAY);
  return { window: { days, since: since.toISOString(), until: until.toISOString() }, rows };
}

type Reader = Pick<Database, "select">;

/** When the newest ingest run that did not fail finished; null before the first one. */
async function newestIngest(db: Reader): Promise<Date | null> {
  const [run] = await db
    .select({ finishedAt: ingestRuns.finishedAt })
    .from(ingestRuns)
    .where(and(ne(ingestRuns.status, "failed"), isNotNull(ingestRuns.finishedAt)))
    .orderBy(desc(ingestRuns.finishedAt))
    .limit(1);
  return run?.finishedAt ?? null;
}

/** Computes the live set from what is stored, without writing. `verify:data` compares with it. */
export async function readLiveSet(db: Reader, cap = LIVE_CAP): Promise<LiveSet | null> {
  const until = await newestIngest(db);
  if (!until) return null;
  const open = await db
    .select({
      id: ads.id,
      title: ads.title,
      company: ads.company,
      url: ads.url,
      workplace: ads.workplace,
      publishedAt: ads.publishedAt,
      locations: ads.locations,
    })
    .from(ads)
    .where(
      and(
        isNull(ads.closedAt),
        gte(ads.publishedAt, new Date(until.getTime() - WINDOW_DAYS[0] * DAY)),
        lte(ads.publishedAt, until),
      ),
    );
  return computeLiveSet(open, until, cap);
}

/** Rebuilds `live_ads` and `live_window`. Returns what was stored; null before any ingest. */
export async function refreshLiveSet(
  db: Database,
  { cap = LIVE_CAP, now = new Date() } = {},
): Promise<LiveSet | null> {
  return db.transaction(async (tx) => {
    // Two overlapping ingests rebuild one after the other.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('live-set'))`);
    const set = await readLiveSet(tx, cap);
    // `delete`, not `truncate`: readers keep seeing the old set until the commit.
    await tx.delete(liveAds);
    await tx.delete(liveWindow).where(eq(liveWindow.id, 1));
    if (!set) return null;
    for (let i = 0; i < set.rows.length; i += CHUNK) {
      await tx.insert(liveAds).values(set.rows.slice(i, i + CHUNK));
    }
    await tx.insert(liveWindow).values({
      id: 1,
      days: set.window.days,
      since: new Date(set.window.since),
      until: new Date(set.window.until),
      ads: set.rows.length,
      computedAt: now,
    });
    return set;
  });
}
