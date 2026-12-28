export const THRESHOLDS = { performance: 85, accessibility: 95 } as const;

export interface Run {
  performance: number;
  accessibility: number;
  bestPractices: number;
  seo: number;
  /** Milliseconds. */
  lcp: number;
  tbt: number;
  cls: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error("median of nothing");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Median of each measure on its own, over the runs of one page. */
export function medianRun(runs: readonly Run[]): Run {
  const of = (key: keyof Run) => median(runs.map((r) => r[key]));
  return {
    performance: of("performance"),
    accessibility: of("accessibility"),
    bestPractices: of("bestPractices"),
    seo: of("seo"),
    lcp: of("lcp"),
    tbt: of("tbt"),
    cls: of("cls"),
  };
}

export function belowThreshold(run: Run): string[] {
  return (Object.keys(THRESHOLDS) as (keyof typeof THRESHOLDS)[])
    .filter((key) => run[key] < THRESHOLDS[key])
    .map((key) => `${key} ${run[key]} < ${THRESHOLDS[key]}`);
}

export function table(rows: readonly { name: string; run: Run }[]): string {
  const line = (cells: readonly string[]) =>
    cells.map((c, i) => (i === 0 ? c.padEnd(14) : c.padStart(8))).join("");
  return [
    line(["page", "perf", "a11y", "best", "seo", "LCP s", "TBT ms", "CLS"]),
    ...rows.map(({ name, run: r }) =>
      line([
        name,
        String(r.performance),
        String(r.accessibility),
        String(r.bestPractices),
        String(r.seo),
        (r.lcp / 1000).toFixed(2),
        r.tbt.toFixed(0),
        r.cls.toFixed(3),
      ]),
    ),
  ].join("\n");
}
