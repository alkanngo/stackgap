/** Posts in, quarterly counts out (data/trends/hn.json). Nothing of a post is kept. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { hnFileSchema, type HnFile } from "../contract";
import { EXTRACTOR_VERSION, extract } from "../lib/extract";
import { isUnfinished, quarterOfMonth } from "./quarters";
import type { ThreadPosts } from "./download";
import type { Post } from "./posts";

export const HN_PATH = "data/trends/hn.json";

/** "Acme | Engineer | Remote": most posts start with the employer's name. */
export function employerOf(title: string): string | null {
  const [first, ...rest] = title.split("|");
  const name = first!.trim();
  return rest.length && name && name.length <= 60 ? name : null;
}

/** The skills one post asks for. The first line is its title. */
export function skillsOfPost({ title, text }: Post): string[] {
  return extract({ title, text, company: employerOf(title) ?? undefined }).map((s) => s.slug);
}

export function aggregateThreads(threads: readonly ThreadPosts[]): HnFile {
  const quarters = new Map<string, { threads: number; ads: number; skills: Map<string, number> }>();
  for (const { month, posts } of threads) {
    const key = quarterOfMonth(month);
    let tally = quarters.get(key);
    if (!tally) quarters.set(key, (tally = { threads: 0, ads: 0, skills: new Map() }));
    tally.threads += 1;
    for (const post of posts) {
      tally.ads += 1;
      for (const slug of skillsOfPost(post)) {
        tally.skills.set(slug, (tally.skills.get(slug) ?? 0) + 1);
      }
    }
  }
  return hnFileSchema.parse({
    version: 1,
    extractorVersion: EXTRACTOR_VERSION,
    quarters: [...quarters]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([quarter, t]) => ({
        quarter,
        threads: t.threads,
        ads: t.ads,
        skills: Object.fromEntries([...t.skills].sort(([a], [b]) => (a < b ? -1 : 1))),
      })),
  });
}

/** Months from the first thread to the last that have none. */
export function monthsWithoutThread(months: readonly string[]): string[] {
  const have = new Set(months);
  const sorted = [...have].sort();
  const missing: string[] = [];
  let [year, month] = (sorted[0] ?? "").split("-").map(Number) as [number, number];
  const last = sorted.at(-1) ?? "";
  for (;;) {
    const name = `${year}-${String(month).padStart(2, "0")}`;
    if (!year || name > last) return missing;
    if (!have.has(name)) missing.push(name);
    [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
  }
}

/** The committed file with the day it was read, or null when there is none. */
export function readPrevious(path = HN_PATH): (HnFile & { generated: string }) | null {
  if (!existsSync(path)) return null;
  const raw = JSON.parse(readFileSync(path, "utf8")) as { generated: string };
  return { ...hnFileSchema.parse(raw), generated: raw.generated };
}

/**
 * `generated`, the day the posts were read, moves when something else in the file does, or when
 * a quarter that was not over then has now been read after its end.
 */
export function writeHn(file: HnFile, today: string, path = HN_PATH): void {
  const previous = existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as { generated?: string })
    : {};
  const { generated, ...rest } = previous;
  const keep =
    generated !== undefined &&
    JSON.stringify(rest) === JSON.stringify(file) &&
    !file.quarters.some(
      ({ quarter }) => isUnfinished(quarter, generated) && !isUnfinished(quarter, today),
    );
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify({ generated: keep ? generated : today, ...file }, null, 2)}\n`,
  );
}
