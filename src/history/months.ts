/** The months the trend covers, and whether each one's data can be trusted. */
import type { TrendStatus } from "../contract";

export const FIRST_MONTH = "2016-01";
export const LAST_MONTH = "2026-09";

export function monthRange(from = FIRST_MONTH, to = LAST_MONTH): string[] {
  const index = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
  const out: string[] = [];
  for (let i = index(from); i <= index(to); i++) {
    out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

export interface MonthHealth {
  month: string;
  /** Data/IT ads, after removing duplicates. */
  total: number;
  /** Of those, ads whose description is empty. */
  empty: number;
  medianTextLength: number;
  /** Over all occupation fields, from the source files. */
  all: number;
  unclassified: number;
  /** Data/IT ads from the employer with the most of them. */
  topEmployer: number;
}

export const THRESHOLDS = {
  /** Above this share of unusable ads the month is a gap. */
  gapShare: 0.5,
  /** Above this share of unusable ads the month is partial. */
  partialShare: 0.05,
  /** Partial when the count is below this fraction of the surrounding months' median. */
  lowCount: 0.5,
  /** Partial when the median description is below this fraction of the whole period's. */
  shortText: 0.5,
  /** Partial when one employer has more than this share of the month's ads. */
  oneEmployer: 0.15,
  /** Months on each side that make up "the surrounding months". */
  window: 6,
} as const;

/**
 * Periods where the source has cut whole sentences out of the descriptions, apparently its
 * anonymisation taking words for names: "Linux", "Jira" and "Jenkins" go with them. Seen
 * by comparing the same ad id in the 2020 and 2021 files (2021 lacks the sentences), and in
 * the raw text: "Linux" is in 10-14 % of Data/IT ads in every month outside these periods
 * and in 3-7 % inside them, with a step from one month to the next at each edge. A new
 * source file means checking these ranges again.
 */
export const REDACTED_PERIODS: readonly (readonly [from: string, to: string])[] = [
  ["2020-01", "2022-07"],
  ["2023-01", "2026-09"],
];
export const REDACTED_REASON =
  "the source has removed sentences from the descriptions, so some skills are undercounted";

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

const percent = (share: number) => `${Math.round(share * 100)} %`;

export function assessMonths(
  months: MonthHealth[],
): { month: string; status: TrendStatus; reason: string | null }[] {
  const usualLength = median(months.filter((m) => m.total > 0).map((m) => m.medianTextLength));
  return months.map((m, i) => {
    const { month } = m;
    if (m.total === 0) return { month, status: "gap", reason: "no Data/IT ads in the source" };
    const emptyShare = m.empty / m.total;
    const unclassifiedShare = m.all > 0 ? m.unclassified / m.all : 0;
    const gaps: string[] = [];
    const doubts: string[] = [];
    for (const [share, what] of [
      [emptyShare, "of the ads have no description"],
      [unclassifiedShare, "of all ads in the source have no occupation"],
    ] as const) {
      if (share > THRESHOLDS.gapShare) gaps.push(`${percent(share)} ${what}`);
      else if (share > THRESHOLDS.partialShare) doubts.push(`${percent(share)} ${what}`);
    }
    if (gaps.length) return { month, status: "gap", reason: gaps.join("; ") };

    if (REDACTED_PERIODS.some(([from, to]) => month >= from && month <= to)) {
      doubts.push(REDACTED_REASON);
    }
    if (m.topEmployer / m.total > THRESHOLDS.oneEmployer) {
      doubts.push(`${percent(m.topEmployer / m.total)} of the ads come from a single employer`);
    }

    const around = months
      .slice(Math.max(0, i - THRESHOLDS.window), i + THRESHOLDS.window + 1)
      .filter((other) => other !== m)
      .map((other) => other.total);
    const usual = median(around);
    if (m.total < usual * THRESHOLDS.lowCount) {
      doubts.push(`only ${percent(m.total / usual)} of the usual number of ads for the period`);
    }
    if (m.medianTextLength < usualLength * THRESHOLDS.shortText) {
      doubts.push("descriptions are much shorter than usual");
    }
    return doubts.length
      ? { month, status: "partial", reason: doubts.join("; ") }
      : { month, status: "ok", reason: null };
  });
}
