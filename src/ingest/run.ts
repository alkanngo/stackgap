/** One ingest: fetch every source board, then store each in its own transaction. */
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  adId,
  PLATSBANKEN_BOARD,
  type IngestRunResult,
  type IngestStatus,
  type NormalizedAd,
  type Source,
  type SourceFetchResult,
} from "../contract";
import type { Database } from "../db/client";
import { adSkills, ads, ingestRuns } from "../db/schema";
import { EXTRACTOR_VERSION } from "../lib/extract";
import { cleanSnippet } from "../lib/snippet";
import { fetchAshby } from "./ashby";
import type { Board } from "./boards";
import { companyTexts, skillsOf } from "./company-text";
import { fetchGreenhouse } from "./greenhouse";
import { fetchLever } from "./lever";
import { mapLimit, type FetchJson } from "./http";
import { fetchPlatsbanken } from "./platsbanken";
import { redactContacts } from "./scrub";

export interface Job {
  source: Source;
  board: string;
  fetch: () => Promise<SourceFetchResult & { invalid?: number }>;
}

const FETCHERS = { greenhouse: fetchGreenhouse, ashby: fetchAshby, lever: fetchLever };

export function jobsFor(http: FetchJson, boards: readonly Board[]): Job[] {
  return [
    { source: "platsbanken", board: PLATSBANKEN_BOARD, fetch: () => fetchPlatsbanken(http) },
    ...boards.map((board): Job => ({
      source: board.source,
      board: board.token,
      fetch: () => FETCHERS[board.source](http, board),
    })),
  ];
}

/** A fetch smaller than this share of the previous one is not trusted to close ads. */
export const SUSPICIOUS_SHARE = 0.5;
const CHUNK = 500;

const chunks = <T>(items: readonly T[]) =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) =>
    items.slice(i * CHUNK, (i + 1) * CHUNK),
  );

/**
 * What is stored of an ad. The skills are part of it: they also change with the rules that read
 * the board's other ads, when the ad itself does not.
 */
export function contentHash(ad: NormalizedAd, skills: readonly object[] = []): string {
  const { title, company, city, region, country, locations, workplace } = ad;
  const { language, url, publishedAt, text } = ad;
  return createHash("sha256")
    .update(
      JSON.stringify([
        title,
        company,
        city,
        region,
        country,
        locations,
        workplace,
        language,
        url,
        publishedAt,
        text,
        skills,
      ]),
    )
    .digest("hex");
}

/** Below this many letters and digits, equal texts say nothing about being the same ad. */
const FINGERPRINT_MIN = 200;

/**
 * One-way fingerprint of the description, so that reposts can be told apart from new ads. Case,
 * punctuation and layout are ignored.
 */
export function textHash(text: string): string | null {
  const words =
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.join(" ") ?? "";
  return words.length < FINGERPRINT_MIN ? null : createHash("sha256").update(words).digest("hex");
}

/** The ad's text is read here and goes no further. */
function toRows(ad: NormalizedAd, now: Date, repeated: ReadonlySet<string>) {
  const id = adId(ad.source, ad.externalId);
  const { text, publishedAt, ...meta } = ad;
  const skills = skillsOf(ad, repeated).map((skill) => ({
    adId: id,
    skillSlug: skill.slug,
    requirement: skill.requirement,
    snippet: cleanSnippet(skill.snippet),
  }));
  return {
    ad: {
      ...meta,
      id,
      publishedAt: publishedAt ? new Date(publishedAt) : null,
      firstSeenAt: now,
      lastSeenAt: now,
      closedAt: null,
      textHash: textHash(text),
      extractorVersion: EXTRACTOR_VERSION,
      contentHash: contentHash(ad, skills),
    },
    skills,
  };
}

export interface Stored {
  inserted: number;
  updated: number;
  closed: number;
  status: IngestStatus;
  error: string | null;
}

export async function store(
  db: Database,
  result: SourceFetchResult & { invalid?: number },
  now = new Date(),
): Promise<Stored> {
  const { source, board } = result;
  return db.transaction(async (tx) => {
    // Two overlapping runs would otherwise both insert the same new ad.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ingest:${source}:${board}`}))`);
    const [previous] = await tx
      .select({ fetched: ingestRuns.fetched })
      .from(ingestRuns)
      .where(
        and(
          eq(ingestRuns.source, source),
          eq(ingestRuns.board, board),
          ne(ingestRuns.status, "failed"),
        ),
      )
      .orderBy(desc(ingestRuns.startedAt), desc(ingestRuns.id))
      .limit(1);
    const small = !!previous && result.fetched < previous.fetched * SUSPICIOUS_SHARE;

    const repeated = companyTexts(result.ads);
    const rows = result.ads.map((ad) => toRows(ad, now, repeated));
    const known = new Map<string, { hash: string; version: number; closedAt: Date | null }>();
    for (const part of chunks(rows.map((r) => r.ad.id))) {
      const found = await tx
        .select({
          id: ads.id,
          hash: ads.contentHash,
          version: ads.extractorVersion,
          closedAt: ads.closedAt,
        })
        .from(ads)
        .where(inArray(ads.id, part));
      for (const row of found) known.set(row.id, row);
    }

    const fresh = rows.filter((r) => !known.has(r.ad.id));
    const changed = rows.filter((r) => {
      const old = known.get(r.ad.id);
      return (
        old &&
        (old.hash !== r.ad.contentHash ||
          old.version !== EXTRACTOR_VERSION ||
          old.closedAt !== null)
      );
    });

    for (const part of chunks(fresh)) await tx.insert(ads).values(part.map((r) => r.ad));
    for (const { ad } of changed) {
      // Undefined columns are left as they are.
      const set = { ...ad, id: undefined, firstSeenAt: undefined };
      await tx.update(ads).set(set).where(eq(ads.id, ad.id));
    }
    for (const part of chunks(changed.map((r) => r.ad.id))) {
      await tx.delete(adSkills).where(inArray(adSkills.adId, part));
    }
    for (const part of chunks([...fresh, ...changed].flatMap((r) => r.skills))) {
      await tx.insert(adSkills).values(part);
    }
    for (const part of chunks(rows.map((r) => r.ad.id))) {
      await tx.update(ads).set({ lastSeenAt: now }).where(inArray(ads.id, part));
    }

    let closed = 0;
    if (result.complete && !small) {
      const seen = new Set(rows.map((r) => r.ad.id));
      const live = await tx
        .select({ id: ads.id })
        .from(ads)
        .where(and(eq(ads.source, source), eq(ads.board, board), isNull(ads.closedAt)));
      const gone = live.map((r) => r.id).filter((id) => !seen.has(id));
      for (const part of chunks(gone)) {
        await tx.update(ads).set({ closedAt: now }).where(inArray(ads.id, part));
      }
      closed = gone.length;
    }

    const problems = [
      !result.complete && "incomplete fetch",
      result.invalid && `${result.invalid} invalid ads`,
      small && `fetched ${result.fetched}, previous ${previous.fetched}: nothing closed`,
    ].filter(Boolean);
    return {
      inserted: fresh.length,
      updated: changed.length,
      closed,
      status: problems.length ? "partial" : "ok",
      error: problems.length ? problems.join("; ") : null,
    };
  });
}

/** Technical message only: database errors quote query parameters, which hold ad content. */
export function describeError(error: unknown): string {
  const root = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  if (!(root instanceof Error)) return "unknown error";
  const code = "code" in root && typeof root.code === "string" ? ` ${root.code}` : "";
  if (root.name === "ZodError") return "unexpected response shape";
  const message = root.message.startsWith("Failed query") ? "query failed" : root.message;
  return redactContacts(`${root.name}${code}: ${message}`).slice(0, 200);
}

/**
 * Closes the live ads of boards that are no longer listed: no fetch would ever close them. Call
 * it with every listed job, after a run without failures.
 */
export async function closeUnlisted(
  db: Database,
  listed: readonly Pick<Job, "source" | "board">[],
  log?: (result: IngestRunResult) => void,
): Promise<IngestRunResult[]> {
  const keep = new Set(listed.map((job) => `${job.source}/${job.board}`));
  return db.transaction(async (tx) => {
    const boards = await tx
      .selectDistinct({ source: ads.source, board: ads.board })
      .from(ads)
      .where(isNull(ads.closedAt));
    const results: IngestRunResult[] = [];
    for (const { source, board } of boards) {
      if (keep.has(`${source}/${board}`)) continue;
      const now = new Date();
      const gone = await tx
        .update(ads)
        .set({ closedAt: now })
        .where(and(eq(ads.source, source), eq(ads.board, board), isNull(ads.closedAt)))
        .returning({ id: ads.id });
      const run = {
        source,
        board,
        status: "ok" as const,
        apiTotal: null,
        fetched: 0,
        inserted: 0,
        updated: 0,
        closed: gone.length,
        error: "board no longer listed",
      };
      await tx.insert(ingestRuns).values({ ...run, startedAt: now, finishedAt: now });
      const result = { ...run, startedAt: now.toISOString(), finishedAt: now.toISOString() };
      log?.(result);
      results.push(result);
    }
    return results;
  });
}

export interface RunOptions {
  concurrency?: number;
  log?: (result: IngestRunResult) => void;
}

/** Never throws for a source that fails: its run is recorded as failed and closes nothing. */
export async function runIngest(
  db: Database,
  jobs: readonly Job[],
  { concurrency = 4, log }: RunOptions = {},
): Promise<IngestRunResult[]> {
  return mapLimit(jobs, concurrency, async (job) => {
    const startedAt = new Date();
    let fetched = 0;
    let apiTotal: number | null = null;
    let stored: Stored;
    try {
      const result = await job.fetch();
      ({ fetched, apiTotal } = result);
      stored = await store(db, result);
    } catch (error) {
      stored = {
        inserted: 0,
        updated: 0,
        closed: 0,
        status: "failed",
        error: describeError(error),
      };
    }
    const finishedAt = new Date();
    const run = { source: job.source, board: job.board, fetched, apiTotal, ...stored };
    await db.insert(ingestRuns).values({ ...run, startedAt, finishedAt });
    const report = {
      ...run,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
    };
    log?.(report);
    return report;
  });
}
