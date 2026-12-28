/**
 * Downloads one historical file at a time, filters it into the local cache and deletes
 * the zip. A rerun skips files whose cache matches the upstream etag, and resumes a
 * partly downloaded zip.
 */
import { execFile } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import { promisify } from "node:util";
import { createGzip } from "node:zlib";
import { CACHE_DIR, CACHE_VERSION, cachePath, readStats, statsPath, type FileStats } from "./cache";
import { lineSummary, mayBeIt, parseAd, type CachedAd, type RawAd } from "./record";
import { IT_OCCUPATIONS, type OccupationSet } from "./taxonomy";
import { eachZipLine } from "./zip";

export const BASE_URL = "https://data.arbetsformedlingen.se/annonser/historiska/";
export const SOURCE_FILES: readonly string[] = [
  ...Array.from({ length: 10 }, (_, i) => String(2016 + i)),
  "2026-Q1",
  "2026-Q2",
  "2026-Q3",
];

// curl follows the machine's proxy settings, which Node's fetch does not.
const run = promisify(execFile);

async function head(url: string): Promise<{ size: number; etag: string }> {
  const { stdout } = await run("curl", ["-sSIfL", "--retry", "3", url]);
  const header = (key: string) =>
    [...stdout.matchAll(new RegExp(`^${key}:\\s*(.+?)\\s*$`, "gim"))].at(-1)?.[1] ?? "";
  const size = Number(header("content-length"));
  if (!size) throw new Error(`no content length for ${url}`);
  return { size, etag: header("etag").replaceAll('"', "") };
}

async function fetchZip(url: string, path: string, size: number): Promise<void> {
  const have = () => (existsSync(path) ? statSync(path).size : 0);
  if (have() > size) rmSync(path);
  if (have() < size) {
    await run("curl", ["-sSfL", "--retry", "5", "--retry-all-errors", "-C", "-", "-o", path, url]);
  }
  if (have() !== size) throw new Error(`incomplete download of ${url}: ${have()} of ${size}`);
}

/** Streams one zip into its cache file and returns what was seen. */
export async function filterZip(
  zipPath: string,
  outPath: string,
  source: { name: string; size: number; etag: string },
  it: OccupationSet = IT_OCCUPATIONS,
): Promise<FileStats> {
  const stats: FileStats = {
    cacheVersion: CACHE_VERSION,
    ...source,
    lines: 0,
    itAds: 0,
    firstPublished: "",
    lastPublished: "",
    duplicates: 0,
    emptyDescriptions: 0,
    medianTextLength: 0,
    classification: { both: 0, fieldOnly: 0, occupationOnly: 0, occupationDerived: 0 },
    months: {},
  };
  const month = (m: string) => (stats.months[m] ??= { all: 0, unclassified: 0, it: 0, itEmpty: 0 });
  const seen = new Set<string>();
  const lengths: number[] = [];
  const gzip = createGzip();
  const file = createWriteStream(`${outPath}.part`);
  gzip.pipe(file);
  let pending: string[] = [];

  await eachZipLine(zipPath, (line) => {
    stats.lines += 1;
    const summary = lineSummary(line);
    const counts = month(summary.month ?? "unknown");
    counts.all += 1;
    if (!summary.classified) counts.unclassified += 1;
    if (!mayBeIt(line, it)) return;
    const raw = parseAd(JSON.parse(line) as RawAd, it);
    if (!raw) {
      // Passed the prefilter on its occupation, but its own field says otherwise.
      if (summary.classified) stats.classification.occupationOnly += 1;
      return;
    }
    if (raw.byField === null) stats.classification.occupationDerived += 1;
    else if (raw.byOccupation === false) stats.classification.fieldOnly += 1;
    else if (raw.byOccupation) stats.classification.both += 1;
    if (seen.has(raw.id)) {
      stats.duplicates += 1;
      return;
    }
    seen.add(raw.id);
    const { id, publicationMonth, title, text, company, publicationDate } = raw;
    stats.itAds += 1;
    const its = month(publicationMonth);
    its.it += 1;
    if (!text) {
      its.itEmpty += 1;
      stats.emptyDescriptions += 1;
    }
    lengths.push(text.length);
    if (!stats.firstPublished || publicationDate < stats.firstPublished) {
      stats.firstPublished = publicationDate;
    }
    if (publicationDate > stats.lastPublished) stats.lastPublished = publicationDate;
    pending.push(JSON.stringify({ id, publicationMonth, title, text, company } satisfies CachedAd));
  });

  // Written in slices so the gzip stream can drain between them.
  for (let i = 0; i < pending.length; i += 1000) {
    if (!gzip.write(`${pending.slice(i, i + 1000).join("\n")}\n`)) await once(gzip, "drain");
  }
  pending = [];
  gzip.end();
  await finished(file);
  renameSync(`${outPath}.part`, outPath);
  lengths.sort((a, b) => a - b);
  stats.medianTextLength = lengths[lengths.length >> 1] ?? 0;
  return stats;
}

export async function downloadHistory(
  log: (line: string) => void,
  dir = CACHE_DIR,
  names: readonly string[] = SOURCE_FILES,
): Promise<void> {
  const tmp = join(dir, "tmp");
  mkdirSync(tmp, { recursive: true });
  const done = new Map(readStats(dir).map((s) => [s.name, s]));
  for (const name of names) {
    const file = `${name}.jsonl.zip`;
    const url = `${BASE_URL}${file}`;
    const remote = await head(url);
    const previous = done.get(name);
    if (
      previous?.etag === remote.etag &&
      previous.cacheVersion === CACHE_VERSION &&
      existsSync(cachePath(dir, name))
    ) {
      log(`${name}: cached (${previous.itAds} IT ads)`);
      continue;
    }
    const zip = join(tmp, file);
    await fetchZip(url, zip, remote.size);
    const stats = await filterZip(zip, cachePath(dir, name), { name, ...remote });
    await writeFile(statsPath(dir, name), `${JSON.stringify(stats, null, 1)}\n`);
    rmSync(zip);
    log(describeStats(stats));
  }
}

export function describeStats(s: FileStats): string {
  const c = s.classification;
  return (
    `${s.name}: lines=${s.lines} it=${s.itAds} published=${s.firstPublished}..${s.lastPublished} ` +
    `dup=${s.duplicates} empty=${s.emptyDescriptions} medianLen=${s.medianTextLength} ` +
    `class[both=${c.both} fieldOnly=${c.fieldOnly} occOnly=${c.occupationOnly} derived=${c.occupationDerived}]`
  );
}
