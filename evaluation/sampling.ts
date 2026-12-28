/** Seeded, stratified choice of ads. The same seed and the same live ads give the same sample. */
import { createHash } from "node:crypto";

/** Round 3, the published one. Rounds 1 and 2 are under evaluation/development/. */
export const SEED = "stackgap-eval-3";

export interface Candidate {
  id: string;
  source: string;
  language: string | null;
}

export const STRATA = [
  { name: "platsbanken-sv", size: 30, has: (a: Candidate) => isPlatsbanken(a, "sv") },
  { name: "platsbanken-en", size: 10, has: (a: Candidate) => isPlatsbanken(a, "en") },
  { name: "greenhouse", size: 10, has: (a: Candidate) => a.source === "greenhouse" },
  { name: "ashby", size: 10, has: (a: Candidate) => a.source === "ashby" },
] as const;

function isPlatsbanken(ad: Candidate, language: string) {
  return ad.source === "platsbanken" && ad.language === language;
}

const rank = (seed: string, id: string) =>
  createHash("sha256").update(`${seed}:${id}`).digest("hex");

/** Every candidate of a stratum in its seeded order; the sample is the first `size` of each. */
export function seededOrder<T extends Candidate>(ads: readonly T[], seed = SEED): T[] {
  const keyed = ads.map((ad) => ({ ad, key: rank(seed, ad.id) }));
  return keyed.sort((a, b) => a.key.localeCompare(b.key)).map((k) => k.ad);
}

export function stratifiedSample<T extends Candidate>(ads: readonly T[], seed = SEED) {
  return STRATA.flatMap(({ name, size, has }) => {
    const pool = ads.filter(has);
    if (pool.length < size) throw new Error(`${name}: ${pool.length} ads, ${size} needed`);
    return seededOrder(pool, seed)
      .slice(0, size)
      .map((ad) => ({ ...ad, stratum: name }));
  });
}

export interface Seen {
  id: string;
  company: string;
  title: string;
  /** One-way hash of the description; null when unknown or too short to tell ads apart. */
  textHash: string | null;
}

const posting = (ad: Seen) => `${ad.company.trim()}\n${ad.title.trim()}`.toLowerCase();

/**
 * Leaves out every ad that an earlier round has seen (same id, same company and title, or same
 * description) and keeps one of each description among the rest, in the order given.
 */
export function unseen<T extends Seen>(candidates: readonly T[], used: readonly Seen[]): T[] {
  const ids = new Set(used.map((ad) => ad.id));
  const postings = new Set(used.map(posting));
  const hashes = new Set(used.flatMap((ad) => ad.textHash ?? []));
  return candidates.filter((ad) => {
    if (ids.has(ad.id) || postings.has(posting(ad))) return false;
    if (ad.textHash === null) return true;
    if (hashes.has(ad.textHash)) return false;
    hashes.add(ad.textHash);
    return true;
  });
}
