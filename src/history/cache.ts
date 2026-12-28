/** The local, gitignored cache: one gzipped JSONL of Data/IT ads per source file. */
import { createReadStream, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import type { CachedAd } from "./record";

export const CACHE_DIR = "evidence/history-cache";
/** Bump when the cached records change, so that the files are fetched again. */
export const CACHE_VERSION = 2;

export interface MonthCounts {
  /** All ads in the file published in the month, whatever their field. */
  all: number;
  /** Of those, ads with no occupation classification at all. */
  unclassified: number;
  it: number;
  itEmpty: number;
}

export interface FileStats {
  cacheVersion: number;
  name: string;
  size: number;
  etag: string;
  lines: number;
  itAds: number;
  firstPublished: string;
  lastPublished: string;
  /** Data/IT records repeating an id already seen in the same file (written once). */
  duplicates: number;
  emptyDescriptions: number;
  medianTextLength: number;
  /** How the own field label and the occupation name agree, over records that have both. */
  classification: {
    both: number;
    fieldOnly: number;
    occupationOnly: number;
    occupationDerived: number;
  };
  months: Record<string, MonthCounts>;
}

export const cachePath = (dir: string, name: string) => join(dir, `${name}.jsonl.gz`);
export const statsPath = (dir: string, name: string) => join(dir, `${name}.stats.json`);

export function readStats(dir: string): FileStats[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".stats.json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as FileStats);
}

export async function eachCachedAd(path: string, onAd: (ad: CachedAd) => void): Promise<void> {
  const input = createReadStream(path).pipe(createGunzip());
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (line) onAd(JSON.parse(line) as CachedAd);
  }
}
