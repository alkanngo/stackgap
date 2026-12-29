/** The time axis of the chart: one straight axis, every month as wide as every other. */

/**
 * @param from The first month shown, as an index into the history; `to` the last.
 * @param after Months between the last one and today, for which there is room and no data.
 */
export function timeScale(from: number, to: number, after = 0) {
  const units = to - from + 1 + after;
  /** Where the boundary `month` months after the start stands, as a CSS length. */
  const at = (month: number): string => `${(month / units) * 100}%`;
  /** The month under a point `x` pixels into a plot `width` pixels wide. */
  const monthAt = (x: number, width: number): number =>
    Math.min(to, Math.max(from, from + Math.floor((x / width) * units)));
  return { units, at, monthAt };
}

/** Whole months from one month, as `2026-09`, to another. */
export function monthsBetween(first: string, last: string): number {
  const count = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return count(last) - count(first);
}
