/** Turns the local cache into data/trends/trends.json with the shared extractor. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname } from "node:path";
import { Worker } from "node:worker_threads";
import { trendsFileSchema } from "../contract";
import { EXTRACTOR_VERSION } from "../lib/extract";
import { CACHE_DIR, cachePath, readStats, type FileStats } from "./cache";
import { BASE_URL } from "./download";
import { assessMonths, monthRange, type MonthHealth } from "./months";
import { repostFinder } from "./reposts";
import type { ExtractedAd } from "./worker";

export const TRENDS_PATH = "data/trends/trends.json";

function extractFile(path: string): Promise<ExtractedAd[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      workerData: path,
      execArgv: ["--import", "tsx"],
    });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => code && reject(new Error(`worker exited with ${code}`)));
  });
}

interface Tally {
  /** Ads before reposts are merged. */
  raw: number;
  total: number;
  empty: number;
  withoutSkills: number;
  lengths: number[];
  skills: Map<string, number>;
  employers: Map<string, number>;
}

export async function aggregate(
  log: (line: string) => void,
  options: { dir?: string; out?: string; names?: readonly string[]; workers?: number } = {},
) {
  const { dir = CACHE_DIR, out = TRENDS_PATH } = options;
  const files = readStats(dir).filter((f) => options.names?.includes(f.name) ?? true);
  if (files.length === 0) throw new Error(`no cached files in ${dir}: run the download first`);

  // The machine is shared, so the default leaves cores free.
  const workers = options.workers ?? Math.min(3, Math.max(1, availableParallelism() - 1));
  const results: ExtractedAd[][] = new Array(files.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < files.length) {
        const i = next++;
        results[i] = await extractFile(cachePath(dir, files[i]!.name));
      }
    }),
  );

  const months = monthRange();
  const tallies = new Map<string, Tally>(
    months.map((m) => [
      m,
      {
        raw: 0,
        total: 0,
        empty: 0,
        withoutSkills: 0,
        lengths: [],
        skills: new Map(),
        employers: new Map(),
      },
    ]),
  );
  // Files are taken in name order, so the first file to carry an id decides its month.
  const seen = new Set<string>();
  const repostOf = repostFinder<ExtractedAd>();
  const reposts = new Map<string, number>();
  files.forEach((file, i) => {
    let repeated = 0;
    let outside = 0;
    for (const ad of results[i]!) {
      const { id, month, length, employer } = ad;
      const slugs = new Set(ad.skills);
      if (seen.has(id)) {
        repeated += 1;
        continue;
      }
      seen.add(id);
      const tally = tallies.get(month);
      if (!tally) {
        outside += 1;
        continue;
      }
      tally.raw += 1;
      if (repostOf(ad)) {
        const year = month.slice(0, 4);
        reposts.set(year, (reposts.get(year) ?? 0) + 1);
        continue;
      }
      tally.total += 1;
      tally.lengths.push(length);
      if (employer) tally.employers.set(employer, (tally.employers.get(employer) ?? 0) + 1);
      if (length === 0) tally.empty += 1;
      if (slugs.size === 0) tally.withoutSkills += 1;
      for (const slug of slugs) tally.skills.set(slug, (tally.skills.get(slug) ?? 0) + 1);
    }
    log(
      `${file.name}: ads=${results[i]!.length} alreadyInEarlierFile=${repeated} outsidePeriod=${outside}`,
    );
  });

  for (const [year, merged] of [...reposts].sort()) log(`${year}: reposts merged=${merged}`);

  const health: MonthHealth[] = months.map((month) => {
    const t = tallies.get(month)!;
    t.lengths.sort((a, b) => a - b);
    const inSources = (key: "all" | "unclassified") =>
      files.reduce((sum, f) => sum + (f.months[month]?.[key] ?? 0), 0);
    return {
      month,
      total: t.total,
      empty: t.empty,
      medianTextLength: t.lengths[t.lengths.length >> 1] ?? 0,
      all: inSources("all"),
      unclassified: inSources("unclassified"),
      topEmployer: Math.max(0, ...t.employers.values()),
    };
  });
  const assessed = assessMonths(health);

  const data = {
    version: 1 as const,
    extractorVersion: EXTRACTOR_VERSION,
    sources: files.map((f: FileStats) => ({
      file: `${BASE_URL}${f.name}.jsonl.zip`,
      size: f.size,
      etag: f.etag,
      lines: f.lines,
      itAds: f.itAds,
    })),
    months: assessed.map(({ month, status, reason }) => {
      const t = tallies.get(month)!;
      return {
        month,
        status,
        ...(reason ? { reason } : {}),
        totalAds: t.total,
        rawAds: t.raw,
        withoutSkills: t.withoutSkills,
        skills: Object.fromEntries([...t.skills].sort(([a], [b]) => (a < b ? -1 : 1))),
      };
    }),
  };
  trendsFileSchema.parse(data);
  writeTrends(out, data);
  const count = (s: string) => assessed.filter((m) => m.status === s).length;
  log(
    `months=${assessed.length} ok=${count("ok")} partial=${count("partial")} gap=${count("gap")} ` +
      `ads=${data.months.reduce((n, m) => n + m.totalAds, 0)} ` +
      `beforeReposts=${data.months.reduce((n, m) => n + m.rawAds, 0)} extractor=v${EXTRACTOR_VERSION} -> ${out}`,
  );
  return data;
}

/** The generation date only moves when something else in the file does. */
function writeTrends(path: string, data: object): void {
  const previous = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as { generated?: string })
    : {};
  const { generated, ...rest } = previous;
  const same = JSON.stringify(rest) === JSON.stringify(data);
  const file = {
    generated: same && generated ? generated : new Date().toISOString().slice(0, 10),
    ...data,
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}
