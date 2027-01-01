/**
 * What employers asked us to leave out: data/exclusions.json. An excluded board is never read,
 * excluded ads from elsewhere are skipped, and what is stored of them is deleted, also from
 * stored reports. How the owner handles a request: README.md.
 */
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import list from "../../data/exclusions.json";
import { SOURCES, type Source, type StoredReport } from "../contract";
import type { Database } from "../db/client";
import { ads, reports } from "../db/schema";

const record = { date: z.iso.date(), issue: z.int().positive() };
export const exclusionsSchema = z.array(
  z.union([
    z.strictObject({ source: z.enum(SOURCES), board: z.string().min(1), ...record }),
    z.strictObject({ company: z.string().trim().min(1), ...record }),
    /** An ad id (`source:externalId`) or the ad's link. */
    z.strictObject({ ad: z.string().min(1), ...record }),
  ]),
);
export type Exclusion = z.infer<typeof exclusionsSchema>[number];

/** A file of another shape stops the ingest: a request must not be dropped silently. */
export const EXCLUSIONS: readonly Exclusion[] = exclusionsSchema.parse(list);

const LEGAL_FORMS = new Set(
  (
    "ab aktiebolag publ hb kb inc incorporated llc llp ltd limited plc corp corporation co " +
    "company gmbh ag se as asa aps oy oyj bv nv sa sas sarl srl spa pty pte kk"
  ).split(" "),
);

/** A company name without case, spacing and legal form. */
export function companyKey(name: string): string {
  const words = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[./]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  while (words.length > 1 && LEGAL_FORMS.has(words.at(-1)!)) words.pop();
  // Swedish names also put it first: "AB Example".
  while (words.length > 1 && words[0] === "ab") words.shift();
  return words.join("");
}

const decoded = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};
const AD_ID = new RegExp(`^(${SOURCES.join("|")}):`);

/** The ad id an entry gives, plain, encoded or as the site's own address of the ad. */
function idIn(entry: string): string | undefined {
  const path = URL.canParse(entry)
    ? /^\/jobs\/([^/]+)\/?$/.exec(new URL(entry).pathname)?.[1]
    : null;
  const id = decoded(path ?? entry);
  return AD_ID.test(id) ? id : undefined;
}

/**
 * Whether a link given in a request is the ad's link. A query or fragment added to it (tracking)
 * does not matter; what the ad's own link carries there must be the same.
 */
function sameLink(given: string, url: string): boolean {
  if (!URL.canParse(given) || !URL.canParse(url)) return given === url;
  const [a, b] = [new URL(given), new URL(url)];
  const path = (u: URL) => u.pathname.replace(/\/+$/, "");
  return (
    a.host === b.host &&
    path(a) === path(b) &&
    [...b.searchParams].every(([key, value]) => a.searchParams.getAll(key).includes(value)) &&
    (b.hash.length <= 1 || a.hash === b.hash)
  );
}

export interface Subject {
  source?: Source;
  board?: string;
  company?: string;
  id?: string;
  url?: string;
}

function names(entry: Exclusion, subject: Subject): boolean {
  if ("company" in entry) {
    return (
      subject.company !== undefined && companyKey(subject.company) === companyKey(entry.company)
    );
  }
  if ("ad" in entry) {
    const id = idIn(entry.ad);
    if (id !== undefined) return subject.id === id;
    return subject.url !== undefined && sameLink(entry.ad, subject.url);
  }
  return subject.source === entry.source && subject.board === entry.board;
}

/** Whether any entry names this board or ad; `used` collects the entries that do. */
export function isExcluded(
  exclusions: readonly Exclusion[],
  subject: Subject,
  used?: Set<Exclusion>,
): boolean {
  const matching = exclusions.filter((entry) => names(entry, subject));
  for (const entry of matching) used?.add(entry);
  return matching.length > 0;
}

type Named = { id: string; company: string };
type NamedAds = { matches: Named[]; closest?: Named[]; withdrawn?: boolean };

/**
 * A stored report without the ads that match, or null when it names none. The counts stay: they
 * name nobody. Version 1 keeps one set of names, version 2 one set per region.
 */
export function withoutAds(payload: unknown, gone: (ad: Named) => boolean): unknown {
  const copy = structuredClone(payload) as { version: number; named?: unknown };
  if (!copy.named) return null;
  const sets = (
    copy.version === 1 ? [copy.named] : Object.values(copy.named as object)
  ) as NamedAds[];
  let changed = false;
  for (const set of sets) {
    for (const key of ["matches", "closest"] as const) {
      const before = set[key];
      if (!before) continue;
      const after = before.filter((ad) => !gone(ad));
      if (after.length === before.length) continue;
      set[key] = after;
      // The page then says why a list is short or empty.
      set.withdrawn = true;
      changed = true;
    }
  }
  return changed ? copy : null;
}

/**
 * Deletes the stored ads that match, open and closed, with their skills, live set rows and saved
 * jobs, and takes them out of stored reports. All or nothing.
 */
export async function purgeExcluded(
  db: Database,
  exclusions: readonly Exclusion[],
  used?: Set<Exclusion>,
) {
  if (exclusions.length === 0) return { ads: 0, reports: 0 };
  return db.transaction(async (tx) => {
    const stored = await tx
      .select({
        id: ads.id,
        source: ads.source,
        board: ads.board,
        company: ads.company,
        url: ads.url,
      })
      .from(ads);
    const ids = stored.filter((ad) => isExcluded(exclusions, ad, used)).map((ad) => ad.id);
    // Skills, the live set and saved jobs go with the ad (foreign keys cascade).
    for (let i = 0; i < ids.length; i += 1000) {
      await tx.delete(ads).where(inArray(ads.id, ids.slice(i, i + 1000)));
    }
    const dropped = new Set(ids);
    let cleaned = 0;
    // A report made meanwhile waits until this is done.
    await tx.execute(sql`lock table reports in share row exclusive mode`);
    for (const report of await tx.select().from(reports)) {
      const payload = withoutAds(
        report.payload,
        (ad) => dropped.has(ad.id) || isExcluded(exclusions, ad, used),
      );
      if (!payload) continue;
      await tx
        .update(reports)
        .set({ payload: payload as StoredReport })
        .where(inArray(reports.id, [report.id]));
      cleaned++;
    }
    return { ads: ids.length, reports: cleaned };
  });
}
