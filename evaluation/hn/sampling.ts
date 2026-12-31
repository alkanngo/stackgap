/**
 * Which Hacker News posts were developed on, and which 40 are scored. Both are seeded draws, so
 * the same posts give the same sample. A post developed on, or a repost of one, is never scored.
 */
import { createHash } from "node:crypto";
import { unseen, type Seen } from "../sampling";

export const SEED = "stackgap-hn-eval-1";
export const DEVELOPMENT_SEED = "stackgap-hn-dev";
export const DEVELOPMENT_SIZE = 1500;
export const SAMPLE_SIZE = 40;

export interface HnCandidate extends Seen {
  /** Year of the thread. */
  year: string;
}

const rank = (seed: string, key: string) =>
  createHash("sha256").update(`${seed}:${key}`).digest("hex");

export function order<T extends { id: string }>(items: readonly T[], seed: string): T[] {
  return items
    .map((item) => ({ item, key: rank(seed, item.id) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((k) => k.item);
}

export function textHashOf(text: string): string {
  return createHash("sha256").update(text.replace(/\s+/g, " ").toLowerCase()).digest("hex");
}

/** The sample size shared over the years as evenly as it divides; the seed picks who gets one more. */
export function perYear(years: readonly string[], size = SAMPLE_SIZE): Map<string, number> {
  const picked = order(
    years.map((id) => ({ id })),
    SEED,
  );
  const base = Math.floor(size / years.length);
  return new Map(picked.map(({ id }, i) => [id, base + (i < size % years.length ? 1 : 0)]));
}

export function drawSample<T extends HnCandidate>(posts: readonly T[]): T[] {
  const development = order(posts, DEVELOPMENT_SEED).slice(0, DEVELOPMENT_SIZE);
  const fresh = unseen(order(posts, SEED), development);
  const sizes = perYear([...new Set(posts.map((p) => p.year))].sort());
  return [...sizes]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([year, size]) => fresh.filter((p) => p.year === year).slice(0, size));
}
