/** Pure logic of the trends page: selection, period, line breaks, label placement. */
import { formatPercent } from "@/lib/format";
import type { TrendSeries, TrendStatus } from "@/contract";

export const MAX_SKILLS = 6;
/**
 * The chart starts with three lines that can be told apart at a glance: the headline's skill,
 * one that fell and one that rose.
 */
export function defaultSkills(lead: string | null): string[] {
  return [...new Set([...(lead ? [lead] : []), "java", "python"])].slice(0, 3);
}

export const SHOWN = 6;

/**
 * What the comparison lists: the skills that gained and lost the most points, each list strictly
 * in that order. The headline's skill is always among those that rose, in its own place.
 */
export function pickMovers<T extends { slug: string; change: number }>(
  movers: readonly T[],
  lead: string | null,
): { rose: T[]; fell: T[] } {
  const byChange = [...movers].sort((a, b) => b.change - a.change || a.slug.localeCompare(b.slug));
  const up = byChange.filter((m) => m.change > 0);
  const rose = up.slice(0, SHOWN);
  // Were it not among the most points, it takes the last place, which keeps the order.
  const headline = up.slice(SHOWN).find((m) => m.slug === lead);
  if (headline) rose[rose.length - 1] = headline;
  return {
    rose,
    fell: byChange
      .filter((m) => m.change < 0)
      .reverse()
      .slice(0, SHOWN),
  };
}

const FOLDS = "two three four five six seven eight nine ten eleven twelve".split(" ");

/** A multiple in words, rounded down so that it never says more than the figure does. */
export function fold(multiple: number): string {
  if (multiple < 2) return `${(Math.floor(multiple * 10) / 10).toFixed(1)}-fold`;
  const whole = Math.floor(multiple);
  return whole <= 12 ? `${FOLDS[whole - 2]}fold` : `${whole}-fold`;
}

/** The end of the comparison's scale: the next tenth above the largest share. */
export function scaleTop(largest: number): number {
  return Math.max(1, Math.ceil(largest * 10 - 1e-9)) / 10;
}

/** A skill must be this common to lead the page, so that a tiny base cannot win. */
export const LEAD_MIN_BEFORE = 0.01;
export const LEAD_MIN_AFTER = 0.05;

/** The skill whose share grew by the largest factor from the first complete period to today. */
export function leadingRiser<T extends { slug: string; before: number; today: number }>(
  movers: readonly T[],
): T | null {
  const eligible = movers.filter(
    (m) => m.before >= LEAD_MIN_BEFORE && m.today >= LEAD_MIN_AFTER && m.today > m.before,
  );
  eligible.sort((a, b) => b.today / b.before - a.today / a.before || a.slug.localeCompare(b.slug));
  return eligible[0] ?? null;
}

export type Month = {
  month: string;
  status: TrendStatus;
  reason: string | null;
  /** All ads of the month; null for a gap. */
  total: number | null;
};

export type Series = {
  slug: string;
  name: string;
  /** One entry per month; null for a gap. */
  ads: (number | null)[];
};

export function toMonths(series: TrendSeries): Month[] {
  return series.points.map((p) => ({
    month: p.month,
    status: p.status,
    reason: p.reason,
    total: p.totalAds,
  }));
}

export function toSeries(series: TrendSeries): Series {
  return { slug: series.slug, name: series.name, ads: series.points.map((p) => p.ads) };
}

export function shareAt(series: Series, months: readonly Month[], index: number): number | null {
  const ads = series.ads[index];
  const total = months[index]?.total;
  return ads == null || !total ? null : ads / total;
}

export type Span = { status: TrendStatus; from: number; to: number };

/** Runs of months of the same quality, as indexes into `months`, inclusive. */
export function spans(months: readonly Month[], from = 0, to = months.length - 1): Span[] {
  const out: Span[] = [];
  for (let i = from; i <= to; i++) {
    const status = months[i]!.status;
    const last = out[out.length - 1];
    if (last && last.status === status) last.to = i;
    else out.push({ status, from: i, to: i });
  }
  return out;
}

export type Segment = { status: "ok" | "partial"; points: { index: number; share: number }[] };

/**
 * The pieces a line is drawn in. A line never runs across a gap, and never from a complete month
 * to an incomplete one: that step would draw a change the data cannot show.
 */
export function segments(
  series: Series,
  months: readonly Month[],
  from: number,
  to: number,
): Segment[] {
  const out: Segment[] = [];
  for (const span of spans(months, from, to)) {
    if (span.status === "gap") continue;
    let run: Segment | null = null;
    for (let index = span.from; index <= span.to; index++) {
      const share = shareAt(series, months, index);
      if (share === null) {
        run = null;
        continue;
      }
      if (!run) out.push((run = { status: span.status, points: [] }));
      run.points.push({ index, share });
    }
  }
  return out;
}

/**
 * What is drawn of a run of incomplete months: per calendar year one floor, the pooled share of
 * the run's months in that year. Single months are in the readout, the table and the CSV.
 */
export function yearlyFloors(
  points: Segment["points"],
  months: readonly Month[],
): { first: number; last: number; share: number }[] {
  const years = new Map<string, { first: number; last: number; ads: number; total: number }>();
  for (const { index, share } of points) {
    const key = months[index]!.month.slice(0, 4);
    const year = years.get(key) ?? { first: index, last: index, ads: 0, total: 0 };
    year.last = index;
    year.ads += share * months[index]!.total!;
    year.total += months[index]!.total!;
    years.set(key, year);
  }
  return [...years.values()].map((y) => ({
    first: y.first,
    last: y.last,
    share: y.ads / y.total,
  }));
}

/** A period short enough for a button: months of one year share it. */
export function shortPeriodName(period: { from: string; to: string }): string {
  const { from, to } = period;
  return from.slice(0, 4) === to.slice(0, 4) && !(from.endsWith("-01") && to.endsWith("-12"))
    ? `${monthName(from).slice(0, 3)}–${monthName(to)}`
    : periodName(period);
}

/** The share of the ads of the complete months from `from` to `to`, as `trend.period.share`. */
export function periodShare(
  series: Series,
  months: readonly Month[],
  { from, to }: { from: string; to: string },
): number | null {
  let ads = 0;
  let total = 0;
  months.forEach((m, i) => {
    if (m.status !== "ok" || m.month < from || m.month > to) return;
    ads += series.ads[i] ?? 0;
    total += m.total ?? 0;
  });
  return total ? ads / total : null;
}

/** Whole calendar years read as years, anything else by its months. */
export function periodName({ from, to }: { from: string; to: string }): string {
  return from.endsWith("-01") && to.endsWith("-12")
    ? `${from.slice(0, 4)} to ${to.slice(0, 4)}`
    : `${monthName(from)} to ${monthName(to)}`;
}

/**
 * From zero to a round maximum just above the largest share shown (a fraction), with at most six
 * steps, so that the lines use the height.
 */
export function axis(max: number): { max: number; ticks: number[] } {
  const percent = Math.max(max * 100, 1);
  const step = [1, 2, 5, 10, 20, 25].find((s) => percent / s <= 6) ?? 25;
  const count = Math.ceil(percent / step - 1e-9);
  return {
    max: (count * step) / 100,
    ticks: Array.from({ length: count + 1 }, (_, i) => (i * step) / 100),
  };
}

/**
 * Moves label centres apart to at least `gap`, inside [lo, hi], keeping their order. With a
 * height for each label instead, they are boxes: none overlaps the next or leaves [lo, hi].
 */
export function spread(
  wanted: readonly number[],
  gap: number | readonly number[],
  lo: number,
  hi: number,
): number[] {
  const half = (i: number) => (typeof gap === "number" ? 0 : gap[i]! / 2);
  const apart = (a: number, b: number) => (typeof gap === "number" ? gap : half(a) + half(b));
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const placed: number[] = [];
  order.forEach(({ y, i }, n) =>
    placed.push(Math.max(y, n ? placed[n - 1]! + apart(order[n - 1]!.i, i) : lo + half(i))),
  );
  for (let n = placed.length - 1; n >= 0; n--) {
    const { i } = order[n]!;
    placed[n] = Math.min(
      placed[n]!,
      n === placed.length - 1 ? hi - half(i) : placed[n + 1]! - apart(i, order[n + 1]!.i),
    );
  }
  const out = new Array<number>(wanted.length);
  order.forEach(({ i }, n) => (out[i] = placed[n]!));
  return out;
}

/**
 * Heights for labels that share a column with marks: each as near its own mark as it can be,
 * in the marks' order, none over another label or over any mark. All are shares of the plot's
 * height; `marks` rise downwards, sorted, and `clear` is the least distance from a label's middle
 * to a mark's.
 */
export function clearOfMarks(marks: readonly number[], height: number, clear: number): number[] {
  const STEPS = 400;
  const at = (i: number) => height / 2 + (i / STEPS) * (1 - height);
  const free = Array.from({ length: STEPS + 1 }, (_, i) =>
    marks.every((m) => Math.abs(at(i) - m) >= clear - 1e-9),
  );
  const apart = Math.ceil((height / (1 - height)) * STEPS);
  // The cheapest way to place the labels so far with the latest at each step, and where from.
  let cost: number[] = [];
  const from: number[][] = [];
  marks.forEach((mark, k) => {
    let best = Infinity;
    let arg = -1;
    const back: number[] = [];
    cost = free.map((open, i) => {
      const before = i - apart;
      if (k && before >= 0 && cost[before]! < best) [best, arg] = [cost[before]!, before];
      back[i] = arg;
      // Over its mark rather than under it, all else equal.
      const own = Math.abs(at(i) - mark) + (at(i) > mark ? 0.001 : 0);
      return open ? (k ? best : 0) + own : Infinity;
    });
    from.push(back);
  });
  let i = cost.indexOf(Math.min(...cost));
  // With no room for all of them, each stays at its mark.
  if (!Number.isFinite(cost[i])) return [...marks];
  const out = new Array<number>(marks.length);
  for (let k = marks.length - 1; k >= 0; k--) {
    out[k] = at(i);
    i = from[k]![i]!;
  }
  return out;
}

export type Selection = {
  skills: string[];
  from: string | null;
  to: string | null;
  /** Every month on one time axis; else the complete periods are compared. */
  byMonth: boolean;
  /** Whether the incomplete months are drawn, as minimums. */
  minimums: boolean;
};

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * `?skills=a,b&view=month&from=YYYY-MM&to=YYYY-MM&min=1`; a period or `min` implies the months. Unknown skills and months are dropped. No `skills` at all
 * means the default comparison; `skills=` means none.
 */
export function parseSelection(
  params: Params,
  known: { has(slug: string): boolean },
  defaults: readonly string[],
): Selection {
  const raw = first(params.skills);
  const skills = raw === undefined ? [...defaults] : raw.split(",");
  const month = (v: string | undefined) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null);
  return {
    skills: [...new Set(skills)].filter((s) => known.has(s)).slice(0, MAX_SKILLS),
    from: month(first(params.from)),
    to: month(first(params.to)),
    byMonth:
      first(params.view) === "month" ||
      // As the address said it before there were two views.
      first(params.all) === "1" ||
      first(params.min) === "1" ||
      month(first(params.from)) !== null ||
      month(first(params.to)) !== null,
    minimums: first(params.min) === "1",
  };
}

export function toSearch(
  { skills, from, to, byMonth, minimums }: Selection,
  defaults: readonly string[],
): string {
  const parts: string[] = [];
  if (skills.join() !== defaults.join()) parts.push(`skills=${skills.join(",")}`);
  if (from) parts.push(`from=${from}`);
  if (to) parts.push(`to=${to}`);
  // A period or the minimums already say that the months are shown.
  if (minimums) parts.push("min=1");
  else if (byMonth && !from && !to) parts.push("view=month");
  return parts.length ? `?${parts.join("&")}` : "";
}

/** Index range of the chosen period; a period that makes no sense is the whole history. */
export function periodRange(
  months: readonly Month[],
  from: string | null,
  to: string | null,
): [number, number] {
  const last = months.length - 1;
  const a = from ? months.findIndex((m) => m.month >= from) : 0;
  let b = last;
  if (to) while (b >= 0 && months[b]!.month > to) b--;
  return a < 0 || b < a ? [0, last] : [a, b];
}

/** The latest complete month in the range, else the latest with data, else the last. */
export function defaultCursor(months: readonly Month[], from: number, to: number): number {
  for (const wanted of ["ok", "partial"] as const) {
    for (let i = to; i >= from; i--) if (months[i]!.status === wanted) return i;
  }
  return to;
}

/** Each skill keeps its mark while it stays on the chart; a new one takes the first free. */
export function assignSlots(
  previous: ReadonlyMap<string, number>,
  skills: readonly string[],
): Map<string, number> {
  const next = new Map<string, number>();
  for (const s of skills) {
    const kept = previous.get(s);
    if (kept !== undefined) next.set(s, kept);
  }
  const taken = new Set(next.values());
  for (const s of skills) {
    if (next.has(s)) continue;
    let slot = 0;
    while (taken.has(slot)) slot++;
    taken.add(slot);
    next.set(s, slot);
  }
  return next;
}

/** The two complete periods the risers and fallers compare: the first and the latest. */
export function comparablePeriods(months: readonly Month[]) {
  const ok = spans(months).filter((s) => s.status === "ok");
  if (ok.length < 2) return null;
  const period = (s: Span) => ({
    from: months[s.from]!.month,
    to: months[s.to]!.month,
    months: s.to - s.from + 1,
  });
  return { before: period(ok[0]!), after: period(ok[ok.length - 1]!) };
}

const NAMES = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** `2022-12` as `Dec 2022`. */
export function monthName(month: string): string {
  const [year, m] = month.split("-");
  return `${NAMES[Number(m) - 1]} ${year}`;
}

export function percent(share: number): string {
  return formatPercent((share * 100).toFixed(1));
}

/** A change in share, in percentage points, with its sign. */
export function points(change: number): string {
  const value = (Math.abs(change) * 100).toFixed(1);
  return `${change < 0 ? "−" : "+"}${value}`;
}
