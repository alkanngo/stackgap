/** One ingest: fetch every source board, then store each in its own transaction. */
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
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
import { EXCLUSIONS, isExcluded, purgeExcluded, type Exclusion } from "./exclusions";
import { fetchGreenhouse } from "./greenhouse";
import { fetchLever } from "./lever";
import { createOpenStream, HttpError, mapLimit, type FetchJson, type OpenStream } from "./http";
import { fetchPlatsbanken } from "./platsbanken";
import { redactContacts } from "./scrub";

export interface Job {
  source: Source;
  board: string;
  /** The employer of a company board. */
  company?: string;
  fetch: (db?: Database) => Promise<SourceFetchResult>;
}

const FETCHERS = { greenhouse: fetchGreenhouse, ashby: fetchAshby, lever: fetchLever };

/** A first load is made again after this long, and before removal events are dropped (90 days). */
const STREAM_REACH_MS = 80 * 24 * 3600_000;
/**
 * And at least this often: an ad whose occupation is changed to another field leaves the filtered
 * stream without a removal event.
 */
const FULL_EVERY_MS = 30 * 24 * 3600_000;

/** The instant the stream can be read from, or undefined when a first load is due. */
export async function streamSince(db: Database, now = Date.now()): Promise<number | undefined> {
  const last = async (mode: SQL) => {
    const [run] = await db
      .select({ at: ingestRuns.startedAt })
      .from(ingestRuns)
      .where(and(eq(ingestRuns.source, "platsbanken"), mode))
      .orderBy(desc(ingestRuns.startedAt), desc(ingestRuns.id))
      .limit(1);
    return run?.at.getTime();
  };
  const latest = await last(isNotNull(ingestRuns.mode));
  const full = await last(eq(ingestRuns.mode, "full"));
  if (latest === undefined || full === undefined) return undefined;
  if (now - latest > STREAM_REACH_MS || now - full > FULL_EVERY_MS) return undefined;
  const [outdated] = await db
    .select({ id: ads.id })
    .from(ads)
    .where(
      and(
        eq(ads.source, "platsbanken"),
        isNull(ads.closedAt),
        ne(ads.extractorVersion, EXTRACTOR_VERSION),
      ),
    )
    .limit(1);
  return outdated ? undefined : latest;
}

export function jobsFor(
  http: FetchJson,
  boards: readonly Board[],
  { full = false, open = createOpenStream() }: { full?: boolean; open?: OpenStream } = {},
): Job[] {
  return [
    {
      source: "platsbanken",
      board: PLATSBANKEN_BOARD,
      fetch: async (db) =>
        fetchPlatsbanken(open, { since: full || !db ? undefined : await streamSince(db) }),
    },
    ...boards.map((board): Job => ({
      source: board.source,
      board: board.token,
      company: board.company,
      fetch: () => FETCHERS[board.source](http, board),
    })),
  ];
}

/**
 * A first load of Platsbanken with less than this share of the ads now open is not trusted to
 * close any. A board's complete answer is trusted whatever its size.
 */
export const SUSPICIOUS_SHARE = 0.5;
/** More invalid ads than both of these mean a changed format: the run must not look good. */
const INVALID_LIMIT = 5;
const INVALID_SHARE = 0.05;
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
  mode?: "full" | "stream" | null;
}

export async function store(
  db: Database,
  result: SourceFetchResult & { invalid?: number },
  now = new Date(),
): Promise<Stored> {
  const { source, board } = result;
  const invalid = result.invalid ?? 0;
  if (invalid > INVALID_LIMIT && invalid > result.fetched * INVALID_SHARE) {
    throw new Error(`${invalid} of ${result.fetched} ads invalid: nothing stored`);
  }
  /** Neither stored anew nor closed: an older stored version stays as it is. */
  const unread = new Set((result.invalidIds ?? []).map((id) => adId(result.source, id)));
  return db.transaction(async (tx) => {
    // Two overlapping runs would otherwise both insert the same new ad.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ingest:${source}:${board}`}))`);
    const stillOpen = and(eq(ads.source, source), eq(ads.board, board), isNull(ads.closedAt));
    let open = 0;
    if (result.mode === "full") {
      open = (await tx.select({ id: ads.id }).from(ads).where(stillOpen)).length;
    }
    const small =
      result.mode === "full" && result.ads.length + unread.size < open * SUSPICIOUS_SHARE;

    // A stream holds only some of an employer's ads, so the repeated-sentence rule is not applied
    // to Platsbanken at all: an ad reads the same however it came. Measured on the 2,857 ads of
    // the field on 1 January 2027, the rule changed the skills of 30 (4 employers).
    const repeated = source === "platsbanken" ? new Set<string>() : companyTexts(result.ads);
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

    let gone: string[] = [];
    if (result.mode === "stream") {
      // Only what the source says is gone; everything else is still there.
      gone = (result.removed ?? []).map((id) => adId(source, id));
    } else if (result.complete && !small) {
      const seen = new Set(rows.map((r) => r.ad.id));
      const live = await tx.select({ id: ads.id }).from(ads).where(stillOpen);
      gone = live.map((r) => r.id).filter((id) => !seen.has(id) && !unread.has(id));
    }
    let closed = 0;
    for (const part of chunks(gone)) {
      const done = await tx
        .update(ads)
        .set({ closedAt: now })
        .where(and(inArray(ads.id, part), isNull(ads.closedAt)))
        .returning({ id: ads.id });
      closed += done.length;
    }
    if (result.mode === "stream") await tx.update(ads).set({ lastSeenAt: now }).where(stillOpen);

    const problems = [
      !result.complete && "incomplete fetch",
      result.invalid && `${result.invalid} invalid ads`,
      small && `first load holds ${result.ads.length}, open ${open}: nothing closed`,
      result.note,
    ].filter(Boolean);
    return {
      inserted: fresh.length,
      updated: changed.length,
      closed,
      status: problems.length ? "partial" : "ok",
      error: problems.length ? problems.join("; ") : null,
      // The next run reads the stream from this one only when nothing of it is missing.
      mode: result.complete && !small ? (result.mode ?? null) : null,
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
  /** What is left out: data/exclusions.json unless a test says otherwise. */
  exclusions?: readonly Exclusion[];
  /** Where a line about the run as a whole goes. */
  note?: (line: string) => void;
  concurrency?: number;
  log?: (result: IngestRunResult) => void;
}

/** A board that answers 404 no longer exists, and its ads with it. */
async function closeBoard(db: Database, { source, board }: Pick<Job, "source" | "board">) {
  const gone = await db
    .update(ads)
    .set({ closedAt: new Date() })
    .where(and(eq(ads.source, source), eq(ads.board, board), isNull(ads.closedAt)))
    .returning({ id: ads.id });
  return {
    inserted: 0,
    updated: 0,
    closed: gone.length,
    status: "partial" as const,
    error: "board not found (404): its ads are closed",
  };
}

/** Never throws for a source that fails: its run is recorded as failed and closes nothing. */
export async function runIngest(
  db: Database,
  jobs: readonly Job[],
  { concurrency = 4, log, exclusions = EXCLUSIONS, note = console.warn }: RunOptions = {},
): Promise<IngestRunResult[]> {
  const used = new Set<Exclusion>();
  await purgeExcluded(db, exclusions, used);
  // An excluded board is not read at all.
  const read = jobs.filter((job) => !isExcluded(exclusions, job, used));
  const reports = await mapLimit(read, concurrency, async (job) => {
    const startedAt = new Date();
    let fetched = 0;
    let apiTotal: number | null = null;
    let stored: Stored;
    try {
      const result = await job.fetch(db);
      ({ fetched, apiTotal } = result);
      const kept = result.ads.filter(
        (ad) => !isExcluded(exclusions, { ...ad, id: adId(ad.source, ad.externalId) }, used),
      );
      stored = await store(db, { ...result, ads: kept });
    } catch (error) {
      const gone =
        job.source !== "platsbanken" && error instanceof HttpError && error.status === 404;
      stored = gone
        ? await closeBoard(db, job)
        : { inserted: 0, updated: 0, closed: 0, status: "failed", error: describeError(error) };
    }
    const finishedAt = new Date();
    const { mode, ...counts } = stored;
    const run = { source: job.source, board: job.board, fetched, apiTotal, ...counts };
    await db.insert(ingestRuns).values({ ...run, mode, startedAt, finishedAt });
    const report = {
      ...run,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
    };
    log?.(report);
    return report;
  });
  // A mistyped request must not pass unnoticed.
  for (const entry of exclusions.filter((e) => !used.has(e))) {
    note(`exclusion matches no stored or fetched ad: ${JSON.stringify(entry)}`);
  }
  return reports;
}
