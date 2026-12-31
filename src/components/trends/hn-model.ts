/** Pure logic of the Hacker News view: its quarters, periods and names. */
import { isUnfinished } from "@/hn/quarters";

/** A skill is compared only when this many posts of one of the two periods name it. */
export const HN_MIN_POSTS = 50;

export type Quarter = { quarter: string; threads: number; ads: number };
export type HnSeries = { slug: string; name: string; ads: number[] };
export type Period = { from: string; to: string };
export type HnPeriods = { before: Period; after: Period };

/** `2026-Q3` as `Q3 2026`. */
export const quarterName = (quarter: string) => `${quarter.slice(5)} ${quarter.slice(0, 4)}`;

/** A whole calendar year by its number, else its first and last quarter. */
export function hnPeriodName({ from, to }: Period): string {
  return from.endsWith("Q1") && to.endsWith("Q4") && from.slice(0, 4) === to.slice(0, 4)
    ? from.slice(0, 4)
    : `${quarterName(from)} to ${quarterName(to)}`;
}

/**
 * The first calendar year whose four quarters are all there, and the last four finished
 * quarters. Null when the two would share a quarter.
 */
export function hnPeriods(quarters: readonly Quarter[], readOn: string): HnPeriods | null {
  const done = quarters.map((q) => q.quarter).filter((q) => !isUnfinished(q, readOn));
  const year = done
    .map((q) => q.slice(0, 4))
    .find((y) => [1, 2, 3, 4].every((n) => done.includes(`${y}-Q${n}`)));
  if (!year) return null;
  const before = { from: `${year}-Q1`, to: `${year}-Q4` };
  const last = done.slice(-4);
  if (last.length < 4 || last[0]! <= before.to) return null;
  return { before, after: { from: last[0]!, to: last[3]! } };
}

export function shareOf(
  series: HnSeries,
  quarters: readonly Quarter[],
  index: number,
): number | null {
  const total = quarters[index]?.ads;
  return total ? (series.ads[index] ?? 0) / total : null;
}

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const isMonth = (value: string | undefined) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value ?? "");

/**
 * Which source an address asks for. Links made before there were two name months or a view of
 * them, and Hacker News has neither, so they still open the Swedish history.
 */
export function parseSource(params: Params): "hn" | "sweden" {
  const data = first(params.data);
  if (data === "sweden" || data === "hn") return data;
  const old =
    first(params.view) === "month" ||
    first(params.all) === "1" ||
    first(params.min) === "1" ||
    isMonth(first(params.from)) ||
    isMonth(first(params.to));
  return old ? "sweden" : "hn";
}
