import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { getDb, getSql } from "@/db/client";
import { reports } from "@/db/schema";
import { withoutAds } from "@/ingest/exclusions";
import {
  regionSchema,
  REGIONS,
  REPORT_VERSION,
  REPORT_VERSION_2,
  reportBlockSchema,
  reportPayloadV2Schema,
  SOURCES,
  storedReportSchema,
  type FieldPayload,
  type Region,
  type ReportBlock,
  type ReportPayloadV2,
  type Source,
  type StoredReport,
} from "@/contract";
import { closers } from "@/field/model";
import { adLine, closestAds, closestSteps, FEW, fieldModel } from "@/field/summary";
import {
  compareBest,
  createFieldIndex,
  scoreAd,
  scoreAll,
  skillAdCounts,
  skillsShort,
  summarize,
  topNextSkills,
} from "@/lib/match";
import { movedBy } from "@/field/model";
import { bestStep } from "@/field/offer";
import { getDataDate } from "./data-date";
import { AppError } from "./errors";
import { toFieldPayload } from "./field";
import { getLiveWindow, loadLiveAds, type LiveAd } from "./live-ads";
import { findSkill, MAX_REPORT_SKILLS, parseSkillSlugs } from "./skills";

const NAMED_ADS = 5;
const CLOSEST_ADS = 3;
const NEXT_SKILLS = 3;
/** As the front page: two pairs beside single skills, five when there is no single step. */
const PAIRS_BESIDE = 2;
const PAIRS_ALONE = 5;

/** Names kept with a report beside its counts. Reports made before this carry none. */
const namedSchema = z.object({
  /** The best matching ads over the line, best first. */
  matches: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      company: z.string(),
      percent: z.int(),
      held: z.int(),
      skills: z.int(),
      /** ISO 639-1; kept for the tag beside a title that is not English. */
      language: z.string().nullish(),
    }),
  ),
  /** The skills that each move the most ads over the line, most first. */
  next: z.array(z.object({ slug: z.string(), name: z.string(), adsMoved: z.int() })),
  /** Ads short of the line, by how many more skills each needs. The first reports lack it. */
  groups: z.object({ one: z.int(), two: z.int(), more: z.int() }).optional(),
  /** Two skills that move ads together, when single skills move few: as the front page offers. */
  pairs: z
    .array(
      z.object({
        first: z.object({ slug: z.string(), name: z.string() }),
        second: z.object({ slug: z.string(), name: z.string() }),
        adsMoved: z.int(),
      }),
    )
    .optional(),
  /** How many ads of the best step stand in each group short of the line: its rings. */
  rings: z.object({ one: z.int(), two: z.int() }).optional(),
  /** With no match at all: the ads that come nearest, and what each still asks for. */
  closest: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        company: z.string(),
        percent: z.int(),
        held: z.int(),
        skills: z.int(),
        missing: z.array(z.string()),
      }),
    )
    .optional(),
  /** Ads were taken out afterwards: no longer listed, or at their employer's request. */
  withdrawn: z.boolean().optional(),
});
export type ReportNamed = z.infer<typeof namedSchema>;

/** One region of a stored report, as `/r/[id]` and the API show it. */
export type Report = {
  id: string;
  createdAt: string;
  /** The region of the numbers in `payload`. A version 1 report is Worldwide. */
  region: Region;
  /** The region the report was made for. */
  madeFor: Region;
  payload: ReportBlock & { version: typeof REPORT_VERSION | typeof REPORT_VERSION_2 };
  named: ReportNamed | null;
  /**
   * What the region selector shows, frozen with the report; null for a version 1 report, which
   * has one set of numbers and no selector.
   */
  regions: {
    counts: Record<Region, number>;
    windowDays: number | null;
    /** Live ads elsewhere or with no stated place. */
    outside: number | null;
  } | null;
};

/** What version 2 keeps beside the contract's blocks. */
const extrasSchema = z.object({
  named: z.partialRecord(regionSchema, namedSchema).optional(),
  windowDays: z.int().nullish(),
  outside: z.int().nullish(),
});
type Extras = z.infer<typeof extrasSchema>;

const ID_LENGTH = 12;

export function parseReportSkills(skills: readonly string[]): string[] {
  if (skills.length === 0) throw new AppError("BAD_USER_INPUT", "A report needs a skill.");
  return parseSkillSlugs(skills, MAX_REPORT_SKILLS);
}

/** The order of the best ads, as on the job list. One row for repeated ads. */
function bestMatches(ads: readonly LiveAd[], slugs: string[]): ReportNamed["matches"] {
  const mine = new Set(slugs);
  const over = ads.flatMap((ad) => {
    const score = scoreAd(ad.skills, mine);
    if (!score.over) return [];
    return [{ ad, score, held: ad.skills.filter((s) => mine.has(s.slug)).length }];
  });
  over.sort((a, b) => compareBest(a.score, b.score) || a.ad.newest - b.ad.newest);
  const seen = new Map<string, ReportNamed["matches"][number]>();
  for (const { ad, score, held } of over) {
    const key = JSON.stringify([ad.company, ad.title]).toLowerCase();
    if (seen.has(key)) continue;
    seen.set(key, {
      id: ad.id,
      title: ad.title,
      company: ad.company,
      percent: Math.floor((100 * score.have) / score.total),
      held,
      skills: ad.skills.length,
      language: ad.language,
    });
    if (seen.size === NAMED_ADS) break;
  }
  return [...seen.values()];
}

/** The same ads as the front page names when nothing matches. */
function closestMatches(
  payload: FieldPayload,
  slugs: string[],
): NonNullable<ReportNamed["closest"]> {
  const model = fieldModel(payload, slugs);
  return closestAds(payload, model, CLOSEST_ADS).map(({ ad, missing }) => {
    const line = adLine(payload, model, ad);
    return {
      id: line.id,
      title: line.title,
      company: line.company,
      percent: line.percent ?? 0,
      held: line.skills?.matched ?? 0,
      skills: line.skills?.asked ?? 0,
      missing: missing.map((skill) => payload.skills[skill]!.name),
    };
  });
}

/** The pairs the front page offers this stack, frozen. */
function nextPairs(payload: FieldPayload, slugs: string[]): NonNullable<ReportNamed["pairs"]> {
  const model = fieldModel(payload, slugs);
  const best = model.rows[0];
  if (best && best.moved >= FEW) return [];
  const single = best !== undefined || closers(payload, model).size > 0;
  const name = (i: number) => ({ slug: payload.skills[i]!.slug, name: payload.skills[i]!.name });
  return closestSteps(payload, model)
    .pairs.slice(0, single ? PAIRS_BESIDE : PAIRS_ALONE)
    .map(({ first, second, ads }) => ({ first: name(first), second: name(second), adsMoved: ads }));
}

/** Where the ads of this stack's best step (`bestStep`) stand: each is ringed there. */
function ringsOf(
  payload: FieldPayload,
  slugs: string[],
  next: ReportNamed["next"],
  pairs: NonNullable<ReportNamed["pairs"]>,
): ReportNamed["rings"] {
  const best = bestStep([
    ...next.map((skill) => ({ count: skill.adsMoved, added: [skill.slug] })),
    ...pairs.map((pair) => ({ count: pair.adsMoved, added: [pair.first.slug, pair.second.slug] })),
  ]);
  if (!best) return undefined;
  const model = fieldModel(payload, slugs);
  const ringed = movedBy(payload, model, best.added);
  const two = ringed.filter((ad) => model.need[ad]! > 1).length;
  return { one: ringed.length - two, two };
}

function groupsShort(ads: readonly LiveAd[], slugs: string[]): NonNullable<ReportNamed["groups"]> {
  const mine = new Set(slugs);
  const groups = { one: 0, two: 0, more: 0 };
  for (const ad of ads) {
    if (!scoreAd(ad.skills, mine).scored) continue;
    const short = skillsShort(ad.skills, mine);
    if (short > 0) groups[short === 1 ? "one" : short === 2 ? "two" : "more"] += 1;
  }
  return groups;
}

/** The numbers and names of one set of ads: what a version 1 report held. */
function blockOf(
  ads: readonly LiveAd[],
  slugs: string[],
  dataDate: string,
): { block: ReportBlock; named: ReportNamed } {
  const field = toFieldPayload(ads, dataDate);
  const index = createFieldIndex(field);
  const scores = scoreAll(index, slugs);
  const summary = summarize(index, slugs, scores);
  const adCounts = skillAdCounts(index);
  const bySource = Object.fromEntries(SOURCES.map((source) => [source, 0])) as Record<
    Source,
    number
  >;
  for (const ad of ads) bySource[ad.source] += 1;

  // As the front page reads the ads, newest first: its ties between ads are broken that way.
  const shown = toFieldPayload(
    [...ads].sort((a, b) => a.newest - b.newest),
    dataDate,
  );
  const next = topNextSkills(index, slugs, NEXT_SKILLS, scores);
  const pairs = nextPairs(shown, slugs);
  const named = namedSchema.parse({
    rings: ringsOf(shown, slugs, next, pairs),
    matches: bestMatches(ads, slugs),
    next,
    groups: groupsShort(ads, slugs),
    pairs,
    ...(summary.over === 0 && { closest: closestMatches(shown, slugs) }),
  });
  const block = reportBlockSchema.parse({
    dataDate,
    skills: slugs.map((slug) => {
      const i = index.indexBySlug.get(slug);
      return { ...findSkill(slug), ads: i === undefined ? 0 : (adCounts[i] ?? 0) };
    }),
    counts: {
      scored: summary.scored,
      unscored: summary.unscored,
      over: summary.over,
      short: summary.short,
    },
    totals: { liveAds: summary.liveAds, bySource },
    histogram: summary.histogram,
    // An unscored ad is stored as 0 of 0.
    scores: {
      have: Array.from(scores.have, (have, i) => (index.scored[i] ? have : 0)),
      total: Array.from(index.totals, (total, i) => (index.scored[i] ? total : 0)),
    },
    nextBest: summary.nextBest,
  });
  return { block, named };
}

const PLACED = ["north-america", "europe", "sweden", "asia-pacific"];

/** Computes all six regions from one read of the live ads. */
async function compute(slugs: string[], region: Region): Promise<ReportPayloadV2 & Extras> {
  // The transaction only reads; repeatable read keeps ads, skills and data date consistent.
  return getSql().begin("isolation level repeatable read read only", async (sql) => {
    const ads = await loadLiveAds(sql);
    if (ads.length === 0) throw new AppError("NO_DATA", "There are no live ads to report on.");
    const [seen] = await sql<{ at: string }[]>`
      select to_char(max(a.last_seen_at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at
      from live_ads l join ads a on a.id = l.ad_id`;
    const dataDate = (await getDataDate(sql)) ?? seen!.at;
    const window = await getLiveWindow(sql);

    const made = REGIONS.map((one) => {
      const within = one === "worldwide" ? ads : ads.filter((ad) => ad.regions.includes(one));
      return [one, blockOf(within, slugs, dataDate)] as const;
    });
    return {
      version: REPORT_VERSION_2,
      region,
      regions: Object.fromEntries(made.map(([one, r]) => [one, r.block])) as Record<
        Region,
        ReportBlock
      >,
      named: Object.fromEntries(made.map(([one, r]) => [one, r.named])),
      windowDays: window?.days ?? null,
      outside: ads.filter((ad) => !ad.regions.some((r) => PLACED.includes(r))).length,
    };
  });
}

/**
 * The stored payload as it may be shown now: a company board's ad that has closed, or is not stored
 * any more, is not named. Platsbanken's stay. The counts stay, as they name nobody, and the
 * database keeps what was written, so an ad that opens again is named again.
 */
async function stillNamed(raw: unknown): Promise<unknown> {
  const ofBoard: string[] = [];
  withoutAds(raw, ({ id }) => {
    if (!id.startsWith("platsbanken:")) ofBoard.push(id);
    return false;
  });
  if (ofBoard.length === 0) return raw;
  const rows = await getSql()<{ id: string }[]>`
    select id from ads where id = any(${ofBoard}::text[]) and closed_at is null`;
  const open = new Set(rows.map((row) => row.id));
  return withoutAds(raw, ({ id }) => !id.startsWith("platsbanken:") && !open.has(id)) ?? raw;
}

/** The stored payload read for one region; without one, the region it was made for. */
function view(id: string, createdAt: Date, raw: unknown, wanted?: Region | null): Report {
  const stored = storedReportSchema.parse(raw);
  const common = { id, createdAt: createdAt.toISOString() };
  if (stored.version === REPORT_VERSION) {
    const named = z.object({ named: namedSchema.optional() }).parse(raw).named ?? null;
    return {
      ...common,
      region: "worldwide",
      madeFor: "worldwide",
      payload: stored,
      named,
      regions: null,
    };
  }
  const extras = extrasSchema.parse(raw);
  const region = wanted ?? stored.region;
  return {
    ...common,
    region,
    madeFor: stored.region,
    payload: { version: stored.version, ...stored.regions[region] },
    named: extras.named?.[region] ?? null,
    regions: {
      counts: Object.fromEntries(
        REGIONS.map((one) => [one, stored.regions[one].totals.liveAds]),
      ) as Record<Region, number>,
      windowDays: extras.windowDays ?? null,
      outside: extras.outside ?? null,
    },
  };
}

export async function createReport(
  skills: readonly string[],
  region: Region = "worldwide",
): Promise<Report> {
  const stored = await compute(parseReportSkills(skills), region);
  reportPayloadV2Schema.parse(stored);
  const id = nanoid(ID_LENGTH);
  const [row] = await getDb()
    .insert(reports)
    .values({ id, payload: stored as StoredReport })
    .returning();
  if (!row) throw new Error("report insert returned no row");
  return view(id, row.createdAt, await stillNamed(stored));
}

/** The stored payload: never recomputed, and read through `stillNamed`. */
export async function findReport(id: string, region?: Region | null): Promise<Report | null> {
  if (!/^[\w-]{1,40}$/.test(id)) return null;
  const [row] = await getDb().select().from(reports).where(eq(reports.id, id));
  return row ? view(row.id, row.createdAt, await stillNamed(row.payload), region) : null;
}
