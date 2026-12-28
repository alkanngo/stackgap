import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, getSql } from "@/db/client";
import { reports } from "@/db/schema";
import { REPORT_VERSION, reportPayloadSchema, type ReportPayload, type Source } from "@/contract";
import { createFieldIndex, scoreAll, skillAdCounts, summarize } from "@/lib/match";
import { getDataDate } from "./data-date";
import { AppError } from "./errors";
import { toFieldPayload } from "./field";
import { loadLiveAds } from "./live-ads";
import { findSkill, MAX_REPORT_SKILLS, parseSkillSlugs } from "./skills";

export type Report = { id: string; createdAt: string; payload: ReportPayload };

const ID_LENGTH = 12;

export function parseReportSkills(skills: readonly string[]): string[] {
  if (skills.length === 0) throw new AppError("BAD_USER_INPUT", "A report needs a skill.");
  return parseSkillSlugs(skills, MAX_REPORT_SKILLS);
}

/** Computes the report from one consistent snapshot of the data. */
async function compute(slugs: string[]): Promise<ReportPayload> {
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

    return reportPayloadSchema.parse({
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
  });
}

export async function createReport(skills: readonly string[]): Promise<Report> {
  const payload = await compute(parseReportSkills(skills));
  const id = nanoid(ID_LENGTH);
  const [row] = await getDb().insert(reports).values({ id, payload }).returning();
  if (!row) throw new Error("report insert returned no row");
  return { id, createdAt: row.createdAt.toISOString(), payload };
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
  };
}
