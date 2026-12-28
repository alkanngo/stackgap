import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type postgres from "postgres";
import { z } from "zod";
import { getDb, getSql } from "@/db/client";
import { reports } from "@/db/schema";
import { REPORT_VERSION, reportPayloadSchema, type ReportPayload, type Source } from "@/contract";
import {
  createFieldIndex,
  scoreAd,
  scoreAll,
  skillAdCounts,
  skillsShort,
  summarize,
  topNextSkills,
} from "@/lib/match";
import { getDataDate } from "./data-date";
import { AppError } from "./errors";
import { toFieldPayload } from "./field";
import { loadLiveAds, type LiveAd } from "./live-ads";
import { findSkill, MAX_REPORT_SKILLS, parseSkillSlugs } from "./skills";

const NAMED_ADS = 5;
const NEXT_SKILLS = 3;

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
    }),
  ),
  /** The skills that each move the most ads over the line, most first. */
  next: z.array(z.object({ slug: z.string(), name: z.string(), adsMoved: z.int() })),
  /** Ads short of the line, by how many more skills each needs. The first reports lack it. */
  groups: z.object({ one: z.int(), two: z.int(), more: z.int() }).optional(),
});
export type ReportNamed = z.infer<typeof namedSchema>;

export type Report = {
  id: string;
  createdAt: string;
  payload: ReportPayload;
  named: ReportNamed | null;
};

const ID_LENGTH = 12;

export function parseReportSkills(skills: readonly string[]): string[] {
  if (skills.length === 0) throw new AppError("BAD_USER_INPUT", "A report needs a skill.");
  return parseSkillSlugs(skills, MAX_REPORT_SKILLS);
}

/** The job list's order: match, then skills held, then newest. One row for repeated ads. */
async function bestMatches(
  sql: postgres.ISql,
  ads: readonly LiveAd[],
  slugs: string[],
): Promise<ReportNamed["matches"]> {
  const mine = new Set(slugs);
  const over = ads.flatMap((ad) => {
    const score = scoreAd(ad.skills, mine);
    if (!score.over) return [];
    return [{ ad, score, held: ad.skills.filter((s) => mine.has(s.slug)).length }];
  });
  const dates = await sql<{ id: string; at: Date | null }[]>`
    select id, published_at as at from ads where id = any(${over.map((m) => m.ad.id)}::text[])`;
  const published = new Map(dates.map((d) => [d.id, d.at ? new Date(d.at).getTime() : 0]));
  over.sort(
    (a, b) =>
      b.score.have * a.score.total - a.score.have * b.score.total ||
      b.held - a.held ||
      (published.get(b.ad.id) ?? 0) - (published.get(a.ad.id) ?? 0) ||
      (a.ad.id < b.ad.id ? -1 : 1),
  );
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
    });
    if (seen.size === NAMED_ADS) break;
  }
  return [...seen.values()];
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

/** Computes the report from one consistent snapshot of the data. */
async function compute(slugs: string[]): Promise<{ payload: ReportPayload; named: ReportNamed }> {
  // The transaction only reads; repeatable read keeps ads, skills and data date consistent.
  return getSql().begin("isolation level repeatable read read only", async (sql) => {
    const ads = await loadLiveAds(sql);
    if (ads.length === 0) throw new AppError("NO_DATA", "There are no live ads to report on.");
    const [seen] = await sql<{ at: string }[]>`
      select to_char(max(last_seen_at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at
      from ads where closed_at is null`;
    const dataDate = (await getDataDate(sql)) ?? seen?.at;

    const index = createFieldIndex(toFieldPayload(ads, dataDate ?? ""));
    const scores = scoreAll(index, slugs);
    const summary = summarize(index, slugs, scores);
    const adCounts = skillAdCounts(index);
    const bySource: Record<Source, number> = { platsbanken: 0, greenhouse: 0, ashby: 0 };
    for (const ad of ads) bySource[ad.source] += 1;

    const named = namedSchema.parse({
      matches: await bestMatches(sql, ads, slugs),
      next: topNextSkills(index, slugs, NEXT_SKILLS, scores),
      groups: groupsShort(ads, slugs),
    });
    const payload = reportPayloadSchema.parse({
      version: REPORT_VERSION,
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
    return { payload, named };
  });
}

export async function createReport(skills: readonly string[]): Promise<Report> {
  const { payload, named } = await compute(parseReportSkills(skills));
  const id = nanoid(ID_LENGTH);
  const stored = { ...payload, named };
  const [row] = await getDb().insert(reports).values({ id, payload: stored }).returning();
  if (!row) throw new Error("report insert returned no row");
  return { id, createdAt: row.createdAt.toISOString(), payload, named };
}

/** The stored payload as it was written; it is never recomputed. */
export async function findReport(id: string): Promise<Report | null> {
  if (!/^[\w-]{1,40}$/.test(id)) return null;
  const [row] = await getDb().select().from(reports).where(eq(reports.id, id));
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    payload: reportPayloadSchema.parse(row.payload),
    named: z.object({ named: namedSchema.optional() }).parse(row.payload).named ?? null,
  };
}
