/**
 * The time axis of the months. With the minimums drawn it is one straight axis, every month as
 * wide as every other. Without them the lost stretches have nothing to show, so each is closed up
 * to a narrow band and the measured stretches share the width.
 */

export type Run = { status: string; from: number; to: number };
/** A run of months and where it stands, as CSS lengths from the plot's left. */
export type Region<R extends Run = Run> = R & { left: string; width: string };

/**
 * @param runs The months shown, in runs of one quality.
 * @param after Months between the last one and today, for which a straight axis has room.
 * @param broken Whether to close up the lost runs, to `--band-width` each, and to give no
 *   measured run less than `--run-width`. Without a measured and a lost run both, the axis stays
 *   straight.
 */
export function timeScale<R extends Run>(runs: readonly R[], after = 0, broken = false) {
  const months = (r: Run) => r.to - r.from + 1;
  const measured = runs.filter((r) => r.status === "ok");
  const lost = runs.length - measured.length;
  const closed = broken && measured.length > 0 && lost > 0;
  const start = runs[0]!.from;
  let regions: Region<R>[];
  if (closed) {
    const all = measured.reduce((sum, r) => sum + months(r), 0);
    const free = `(100% - ${lost} * var(--band-width))`;
    // The longest takes what the others leave, so that together they fill the plot.
    const longest = measured.reduce((a, b) => (months(b) > months(a) ? b : a));
    const share = (r: Run) => `max(var(--run-width), ${free} * ${months(r) / all})`;
    const others = measured.filter((r) => r !== longest).map(share);
    const before: string[] = [];
    regions = runs.map((r) => {
      const width =
        r.status !== "ok"
          ? "var(--band-width)"
          : r === longest
            ? `calc(${[free, ...others].join(" - ")})`
            : share(r);
      const left = before.length ? `calc(${before.join(" + ")})` : "0%";
      before.push(width);
      return { ...r, left, width };
    });
  } else {
    const units = runs[runs.length - 1]!.to - start + 1 + after;
    const at = (n: number) => `${(n / units) * 100}%`;
    regions = runs.map((r) => ({ ...r, left: at(r.from - start), width: at(months(r)) }));
  }
  const regionOf = (index: number) =>
    regions.find((r) => index <= r.to) ?? regions[regions.length - 1]!;
  /** The place `part` of the way across a month. */
  const place = (index: number, part: number) => {
    const r = regionOf(index);
    return `calc(${r.left} + ${r.width} * ${(index - r.from + part) / months(r)})`;
  };
  return { closed, regions, place };
}

/**
 * The month under a point, from where the runs were laid out: `boxes` in order, in the units of
 * `x`. Past the last run it is the last month.
 */
export function monthAt(
  x: number,
  boxes: readonly { from: number; to: number; left: number; width: number }[],
): number {
  const box = boxes.find((b) => x < b.left + b.width) ?? boxes[boxes.length - 1]!;
  const n = box.to - box.from + 1;
  const into = box.width ? Math.floor(((x - box.left) / box.width) * n) : 0;
  return box.from + Math.min(n - 1, Math.max(0, into));
}

/** Whole months from one month, as `2026-09`, to another. */
export function monthsBetween(first: string, last: string): number {
  const count = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return count(last) - count(first);
}
