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

/** A run of months with a column of its own, and where the column is, as CSS lengths. */
export type Column = { from: number; to: number; left: string; width: string };

/**
 * The complete periods as columns: the longest takes what the others leave, and each is followed
 * by a plain space, the last one too, before today's column. No space stands for any time.
 */
export function columns(runs: readonly { from: number; to: number }[]): Column[] {
  const length = (r: { from: number; to: number }) => r.to - r.from + 1;
  const main = runs.reduce((a, b) => (length(b) > length(a) ? b : a), runs[0]!);
  const rest = `100% - ${runs.length} * var(--gap) - ${runs.length - 1} * var(--short)`;
  const width = (r: { from: number; to: number }) => (r === main ? `(${rest})` : "var(--short)");
  return runs.map((run, i) => ({
    from: run.from,
    to: run.to,
    left: i
      ? `calc(${runs
          .slice(0, i)
          .map((r) => `${width(r)} + var(--gap)`)
          .join(" + ")})`
      : "0%",
    width: `calc${width(run) === "var(--short)" ? "(var(--short))" : width(run)}`,
  }));
}

/** The month under a point, among columns measured where they stand: the nearest column's. */
export function monthInColumns(
  x: number,
  shown: readonly { from: number; to: number; left: number; right: number }[],
): number {
  const away = (c: { left: number; right: number }) => Math.max(c.left - x, x - c.right, 0);
  const c = shown.reduce((a, b) => (away(b) < away(a) ? b : a));
  const into = Math.floor(((x - c.left) / (c.right - c.left)) * (c.to - c.from + 1));
  return c.from + Math.min(c.to - c.from, Math.max(0, into));
}
