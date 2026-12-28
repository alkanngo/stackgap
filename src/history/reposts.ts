/**
 * A repost counts once. Staffing agencies publish the same ad hundreds of times a month,
 * which would let one employer decide a skill's share.
 *
 * Within one month an ad is a repost of an earlier one when all of these hold:
 *  1. the same employer,
 *  2. the same set of extracted skills, and
 *  3. descriptions that share at least 90 % of their runs of five words (Jaccard), after
 *     dropping case, digits, punctuation and spacing.
 *
 * Point 3 covers copies that differ by a city, a date or a reference number. Point 2 keeps
 * apart the ads built on one template that name another technology ("Java developer" and
 * "C# developer"), so merging never changes which combinations of skills were asked for.
 * The first ad is kept and later ones are compared with kept ads only, so small edits do
 * not chain. Ads without an employer or a description are never merged.
 */

export const SHINGLE_WORDS = 5;
export const SIMILARITY = 0.9;

/** Sorted, distinct 32-bit hashes of every run of five words of the normalised text. */
export function fingerprint(text: string): Uint32Array {
  const words =
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  const hashes = new Set<number>();
  const runs = words.length ? Math.max(1, words.length - SHINGLE_WORDS + 1) : 0;
  for (let i = 0; i < runs; i++) hashes.add(hash(words.slice(i, i + SHINGLE_WORDS).join(" ")));
  return Uint32Array.from(hashes).sort();
}

/** FNV-1a. */
function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function similarity(a: Uint32Array, b: Uint32Array): number {
  let shared = 0;
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      shared++;
      i++;
      j++;
    } else if (a[i]! < b[j]!) i++;
    else j++;
  }
  return shared / (a.length + b.length - shared || 1);
}

export interface RepostKey {
  month: string;
  employer: string;
  skills: readonly string[];
  print: Uint32Array;
}

/** Feed ads in a fixed order; returns the kept ad that this one repeats, or null. */
export function repostFinder<T extends RepostKey>(): (ad: T) => T | null {
  const groups = new Map<string, T[]>();
  return (ad) => {
    if (!ad.employer || ad.print.length === 0) return null;
    const key = JSON.stringify([ad.month, ad.employer, [...ad.skills].sort()]);
    const kept = groups.get(key);
    if (!kept) {
      groups.set(key, [ad]);
      return null;
    }
    for (const earlier of kept) {
      const [small, large] = [earlier.print.length, ad.print.length].sort((a, b) => a - b);
      // Sets this different in size cannot reach the threshold.
      if (small! < large! * SIMILARITY) continue;
      if (similarity(earlier.print, ad.print) >= SIMILARITY) return earlier;
    }
    kept.push(ad);
    return null;
  };
}
