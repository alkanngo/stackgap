"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useMemo,
  useState,
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { useQueries } from "@tanstack/react-query";
import { Button, buttonClass } from "@/components/button";
import { isExampleStack } from "@/components/jobs/basis";
import { Metric } from "@/components/metric";
import { SkillCombobox } from "@/components/skill-combobox";
import { EmptyState } from "@/components/states";
import type { TrendsData } from "@/app/trends/data";
import { gqlFetch } from "@/graphql/client";
import { TrendsQuery } from "@/graphql/operations";
import type { SkillWithAds } from "@/server/skills";
import { selectHydrated, selectIsExample, selectSkills, useAppSelector } from "@/simulator";
import { TrendChart, type Line } from "./chart";
import { Mark } from "./mark";
import {
  assignSlots,
  defaultCursor,
  MAX_SKILLS,
  monthName,
  parseSelection,
  percent,
  periodRange,
  shortPeriodName,
  spans,
  toSearch,
  toSeries,
  type Selection,
  type Series,
} from "./model";
import { ChartNotice, type Notice } from "./chart-notice";
import { Compare } from "./compare";
import { PeriodChart } from "./period-chart";
import { Readout } from "./readout";
import { TrendTable } from "./table";
import styles from "./trends.module.css";

async function fetchSeries(slug: string, signal: AbortSignal): Promise<Series> {
  const { trends } = await gqlFetch(TrendsQuery, { skills: [slug] }, { signal });
  const [series] = trends;
  if (!series) throw new Error("No series returned.");
  return toSeries({
    ...series,
    points: series.points.map((p) => ({
      ...p,
      status: p.status.toLowerCase() as "ok" | "partial" | "gap",
      ads: p.ads ?? null,
      totalAds: p.totalAds ?? null,
      share: p.share ?? null,
      reason: p.reason ?? null,
    })),
  });
}

const CHOICE =
  "min-h-11 rounded-control border border-edge px-3 text-sm text-ink-2 hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface";

/** "Aug–Dec 2022" gives up its year on a phone; "2016 to 2019" is all years. */
function splitYear(name: string): { label: string; rest?: string } {
  const year = / (\d{4})$/.exec(name);
  return year && !name.includes(" to ")
    ? { label: name.slice(0, year.index), rest: year[1] }
    : { label: name };
}

export function TrendsView({
  data,
  skills,
}: {
  data: TrendsData;
  skills: readonly SkillWithAds[];
}) {
  const { months, counts, comparison } = data;
  const names = useMemo(() => new Map(skills.map((s) => [s.slug, s.name])), [skills]);
  // The URL is the state: the server read it for the first paint, and Back restores it.
  const searchParams = useSearchParams();
  // A visitor with skills of their own starts from up to three of them. The server, and the
  // first render, only know the default; an address that names skills wins over both.
  const hydrated = useAppSelector(selectHydrated);
  const isExample = useAppSelector(selectIsExample);
  const stack = useAppSelector(selectSkills);
  const mine = new Set(hydrated && !isExample ? stack.filter((s) => names.has(s)) : []);
  const start = mine.size ? [...mine].slice(0, 3) : data.defaults;
  // What gets a dot: the server paints the example's, which is what a new visitor has.
  const dotted = new Set(stack);
  const dotWords = isExampleStack(stack) ? "in the example" : "in my skills";
  const selection = parseSelection(Object.fromEntries(searchParams), names, start);
  const yours = mine.size > 0 && selection.skills.join() === start.join();
  const [picked, setPicked] = useState<number | null>(null);
  // Lines that were there from the start; any other draws itself in when it arrives.
  const [still, setStill] = useState(() => new Set(selection.skills));
  // What the last toggle did, until the chart has been seen.
  const [notice, setNotice] = useState<Notice | null>(null);
  const seen = useCallback(() => setNotice(null), []);
  // The list of the combobox is only filled once someone goes to it.
  const [searching, setSearching] = useState(false);
  const chosen = selection.skills.join();
  // The chart stands over the table and may change its height with its skills: the toggle used
  // is kept where it was on the screen.
  const held = useRef<{ toggle: Element; top: number } | null>(null);
  useLayoutEffect(() => {
    const hold = held.current;
    held.current = null;
    if (!hold?.toggle.isConnected) return;
    const moved = hold.toggle.getBoundingClientRect().top - hold.top;
    if (moved) window.scrollBy({ top: moved, behavior: "instant" });
  }, [chosen]);
  // Next learns of a new address once its own effects have run: a change made before that would
  // leave the address and the page apart. False for the server and while hydrating; the render
  // that makes it true comes after those effects.
  const live = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [marks, setMarks] = useState(() => ({
    chosen,
    slots: assignSlots(new Map(), selection.skills),
  }));
  // Adjusted while rendering, as React advises for state that follows a changed input.
  if (marks.chosen !== chosen) {
    setMarks({ chosen, slots: assignSlots(marks.slots, selection.skills) });
  }
  const { slots } = marks;

  const queries = useQueries({
    queries: selection.skills.map((slug) => ({
      queryKey: ["trend", slug],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchSeries(slug, signal),
      initialData: data.series.find((s) => s.slug === slug),
    })),
  });

  const change = (next: Selection) => {
    if (!live) return;
    window.history.replaceState(null, "", `/trends${toSearch(next, start)}`);
  };
  const add = (slug: string) => {
    if (selection.skills.length >= MAX_SKILLS || selection.skills.includes(slug)) return;
    change({ ...selection, skills: [...selection.skills, slug] });
  };
  const remove = (slug: string) => {
    setStill((previous) => new Set([...previous].filter((s) => s !== slug)));
    change({ ...selection, skills: selection.skills.filter((s) => s !== slug) });
  };

  const nameOf = (slug: string) => names.get(slug) ?? slug;
  const hold = (toggle: Element) => {
    held.current = { toggle, top: toggle.getBoundingClientRect().top };
  };
  const addFrom = (slug: string, toggle: Element) => {
    hold(toggle);
    add(slug);
    const full = selection.skills.length + 1 === MAX_SKILLS;
    setNotice({ words: `${nameOf(slug)} added.${full ? " The chart is full." : ""}`, toggle });
  };
  const removeFrom = (slug: string, toggle: Element) => {
    hold(toggle);
    remove(slug);
    setNotice({ words: `${nameOf(slug)} removed.`, toggle });
  };

  if (months.length === 0) {
    return (
      <main data-own-line>
        <h1 className="sr-only">Trends</h1>
        <EmptyState title="No history loaded">
          The monthly counts are not in the database.
        </EmptyState>
      </main>
    );
  }

  const [from, to] = periodRange(months, selection.from, selection.to);
  const broken = spans(months).filter((s) => s.status === "partial");
  // Without two complete periods there is nothing to compare: only the months.
  const byMonth = selection.byMonth || !comparison;
  const shown = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const cursor =
    picked !== null && shown.includes(picked)
      ? picked
      : defaultCursor(months, from, shown[shown.length - 1]!);
  const lines: Line[] = selection.skills.flatMap((slug, i) => {
    const series = queries[i]?.data;
    return series ? [{ series, slot: slots.get(slug) ?? i, live: data.live[slug] ?? 0 }] : [];
  });
  const loading = selection.skills.filter((_, i) => queries[i]?.isPending);
  const failed = queries.filter((q) => q.isError);

  const first = months[0]!.month;
  const last = months[months.length - 1]!.month;
  const setPeriod = (a: string, b: string) =>
    change({
      ...selection,
      from: a === first ? null : a,
      to: b === last ? null : b,
      byMonth: true,
    });
  const whole = !selection.from && !selection.to;
  const presets = [
    {
      label: "All",
      rest: "months",
      pressed: whole,
      choose: () => setPeriod(first, last),
    },
    ...(comparison
      ? [comparison.before, comparison.after].map((p) => ({
          ...splitYear(shortPeriodName(p)),
          pressed: months[from]!.month === p.from && months[to]!.month === p.to,
          choose: () => setPeriod(p.from, p.to),
        }))
      : []),
  ];
  // Only months with something to plot can be chosen: the incomplete ones when drawn.
  const offered = months
    .filter((m) => m.status === "ok" || (selection.minimums && m.status === "partial"))
    .map((m) => m.month);
  const plotted = shown.map((i) => months[i]!.month).filter((m) => offered.includes(m));
  const firstPlotted = plotted[0] ?? months[shown[0]!]!.month;
  const lastPlotted = plotted[plotted.length - 1] ?? months[shown[shown.length - 1]!]!.month;
  // "All months", or a range that is none of the named ones.
  const dated = whole || presets.every((p) => !p.pressed);
  const gaps = spans(months).filter((s) => s.status === "gap");
  const damaged = spans(months, from, to).some((s) => s.status === "partial");
  const csv = selection.skills.length ? `/trends.csv?skills=${selection.skills.join(",")}` : null;

  return (
    <main data-own-line className={styles.palette}>
      <Compare
        comparison={comparison}
        movers={data.movers}
        lead={data.lead}
        readOn={data.readOn}
        names={names}
        dotted={dotted}
        dotWords={dotWords}
        slots={new Map(selection.skills.map((s) => [s, slots.get(s) ?? 0]))}
        full={selection.skills.length >= MAX_SKILLS}
        onAdd={addFrom}
        onRemove={removeFrom}
      >
        <div className="mt-6 pb-3 md:mt-8">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="timeline" className="wide scroll-mt-4 text-xl font-bold">
              Over time
            </h2>
            {comparison && (
              <div role="group" aria-label="View" className="flex gap-1">
                {(
                  [
                    ["By period", false],
                    ["By month", true],
                  ] as const
                ).map(([label, month]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={byMonth === month}
                    onClick={() => {
                      setPicked(null);
                      change({
                        ...selection,
                        byMonth: month,
                        from: null,
                        to: null,
                        minimums: false,
                      });
                    }}
                    className={CHOICE}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* One short line whoever is reading, so that nothing below it moves. */}
          <p data-testid="whose" className="mt-1 text-sm text-ink-2">
            {yours ? "Your skills." : `Share of each ${byMonth ? "month" : "period"}’s ads.`}
            {mine.size > 0 && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() =>
                    change({ ...selection, skills: [...(yours ? data.defaults : start)] })
                  }
                  className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
                >
                  {yours ? "Show the default" : "Show yours"}
                </button>
              </>
            )}
          </p>
        </div>

        <section aria-label="Choose what to compare" className="pb-2">
          <div className="relative">
            <div className="flex flex-wrap items-center gap-2">
              <ul aria-label="Skills on the chart" className="contents">
                {selection.skills.map((slug) => (
                  <li
                    key={slug}
                    className="flex min-h-11 items-center gap-1.5 rounded-control border border-edge bg-raised pl-2.5 text-sm font-semibold md:gap-2 md:pl-3"
                  >
                    <Mark slot={slots.get(slug) ?? 0} />
                    {names.get(slug)}
                    {/* A narrow chart has no room for names at today's marks: the chip has both. */}
                    <span className="font-normal whitespace-nowrap text-ink-2 md:hidden">
                      <Metric
                        id="trend.live.share"
                        params={{ skill: slug }}
                        value={data.live[slug] ?? 0}
                        format={percent}
                      />
                      <span className="sr-only"> today</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(slug)}
                      aria-label={`Remove ${names.get(slug)}`}
                      className="-ml-2 flex h-11 w-9 items-center justify-center md:-ml-2 md:w-11 rounded-control text-base font-normal text-ink-2 hover:text-ink"
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div
                className="min-w-36 flex-1 sm:w-56 sm:flex-none"
                onFocus={() => setSearching(true)}
                onPointerEnter={() => setSearching(true)}
              >
                {selection.skills.length < MAX_SKILLS ? (
                  <SkillCombobox
                    label="Add a skill"
                    options={searching ? skills : []}
                    // A skill no open ad names still has its history.
                    also={data.historical}
                    owned={new Set(selection.skills)}
                    onAdd={add}
                  />
                ) : (
                  <p className="text-sm text-ink-2">
                    Six skills is the most. Remove one to add another.
                  </p>
                )}
              </div>
            </div>
            {/* Over the space under the chips, which so takes none of its own. */}
            <p role="status" className="absolute top-full text-xs text-ink-2">
              {loading.length > 0 && `Loading ${loading.map((s) => names.get(s) ?? s).join(", ")}`}
            </p>
            {failed.length > 0 && (
              <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                <p className="font-semibold">A line did not load.</p>
                <Button onClick={() => failed.forEach((q) => void q.refetch())}>Try again</Button>
              </div>
            )}
          </div>
        </section>

        {selection.skills.length === 0 ? (
          <EmptyState
            title="Nothing to draw"
            action={
              <Button onClick={() => change({ ...selection, skills: [...start] })}>
                Show the starting skills
              </Button>
            }
          >
            Add a skill to see its share of ads over time.
          </EmptyState>
        ) : (
          <>
            <section id="chart" tabIndex={-1} aria-label="Chart" className="min-w-0 scroll-mt-4">
              {byMonth ? (
                <>
                  <TrendChart
                    months={months}
                    range={[from, to]}
                    lines={lines}
                    cursor={cursor}
                    onCursor={setPicked}
                    still={still}
                    picked={cursor === picked}
                    minimums={selection.minimums}
                    readOn={data.readOn}
                    shown={shown}
                  />
                  {/* Under the chart they set, so that the chart stands still between the views. */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
                    <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
                      {presets.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          aria-pressed={p.pressed}
                          onClick={p.choose}
                          className={CHOICE}
                        >
                          {p.label}
                          {/* A phone has one row: the rest of the name is still read out. */}
                          {p.rest && <span className="max-sm:sr-only"> {p.rest}</span>}
                        </button>
                      ))}
                    </div>
                    {damaged && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={selection.minimums}
                        onClick={() =>
                          change({ ...selection, byMonth: true, minimums: !selection.minimums })
                        }
                        className="group flex min-h-11 items-center gap-2 text-sm font-semibold"
                      >
                        <span aria-hidden="true" className={styles.switch} />
                        Show minimums
                      </button>
                    )}
                    {dated && (
                      <div className="flex flex-wrap gap-2">
                        {(["From", "To"] as const).map((end) => (
                          <label
                            key={end}
                            className="flex items-center gap-1.5 text-sm font-semibold"
                          >
                            {end}
                            <select
                              className={styles.select}
                              value={end === "From" ? firstPlotted : lastPlotted}
                              onChange={(e) => {
                                const value = e.target.value;
                                // The first and last that can be chosen stand for the history's ends,
                                // so that choosing them again brings the breaks back.
                                const start = value === offered[0] ? first : value;
                                const finish = value === offered[offered.length - 1] ? last : value;
                                const a = months[shown[0]!]!.month;
                                const b = months[shown[shown.length - 1]!]!.month;
                                if (end === "From") setPeriod(start, value > b ? finish : b);
                                else setPeriod(value < a ? start : a, finish);
                              }}
                            >
                              {months
                                .filter(
                                  (m) =>
                                    offered.includes(m.month) ||
                                    m.month === (end === "From" ? firstPlotted : lastPlotted),
                                )
                                .map((m) => (
                                  <option key={m.month} value={m.month}>
                                    {monthName(m.month)}
                                  </option>
                                ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  {damaged && selection.minimums && (
                    <p data-testid="chart-key" className="pt-2 text-sm text-ink-2">
                      <span aria-hidden="true" className={styles.keyComplete} /> Complete months{" "}
                      <span aria-hidden="true" className={`${styles.keyPartial} ml-3`} /> At least,
                      per year
                    </p>
                  )}
                </>
              ) : (
                <PeriodChart comparison={comparison!} months={months} lines={lines} still={still} />
              )}
            </section>
            {byMonth && (
              <div className="mt-4 max-w-xl">
                {/* No month is shown until one is picked: an old month must not pass for today. */}
                {cursor === picked ? (
                  <Readout
                    months={months}
                    shown={shown}
                    lines={lines}
                    cursor={cursor}
                    onCursor={setPicked}
                    liveAds={data.liveAds}
                  />
                ) : (
                  <div data-testid="month-hint" className="text-sm text-ink-2">
                    <p className="mb-2">Tap or point at the chart to read a month.</p>
                    <Button onClick={() => setPicked(cursor)}>Read a month</Button>
                  </div>
                )}
              </div>
            )}
            <div className="mt-4 min-w-0 pb-2">
              {broken.length > 0 && (
                <div data-testid="source-note" className="max-w-prose">
                  <p className="text-sm text-ink-2">
                    The public archive lost sentences in some months.
                  </p>
                  <p data-testid="month-counts" className="text-sm text-ink-2">
                    <Metric id="trend.months.status" params={{ status: "ok" }} value={counts.ok} />{" "}
                    complete months,{" "}
                    <Metric
                      id="trend.months.status"
                      params={{ status: "partial" }}
                      value={counts.partial}
                    />{" "}
                    incomplete
                    {counts.gap > 0 && (
                      <>
                        ,{" "}
                        <Metric
                          id="trend.months.status"
                          params={{ status: "gap" }}
                          value={counts.gap}
                        />{" "}
                        without data
                      </>
                    )}
                    .{" "}
                    <Link
                      href="/methods"
                      className="-my-3 inline-block py-3 font-semibold underline underline-offset-4"
                    >
                      How we checked
                    </Link>
                  </p>
                </div>
              )}
              {gaps.length > 0 && (
                <ul data-testid="gap-list" className="mt-3 text-sm text-ink-2">
                  {gaps.map((s) => (
                    <li key={s.from} data-number-source="trend_totals.reason">
                      No line for {monthName(months[s.from]!.month)}
                      {s.to > s.from && ` to ${monthName(months[s.to]!.month)}`}:{" "}
                      {months[s.from]!.reason ?? "no data"}.
                    </li>
                  ))}
                </ul>
              )}
              <TrendTable months={months} range={[from, to]} lines={lines} />
              <div className="flex flex-wrap gap-2 pt-2">
                {csv && (
                  <a href={csv} className={buttonClass("outline")}>
                    CSV of these skills
                  </a>
                )}
                <a href="/trends.csv" className={buttonClass("quiet")}>
                  CSV of everything
                </a>
              </div>
            </div>
          </>
        )}
      </Compare>
      <ChartNotice notice={notice} onSeen={seen} />
    </main>
  );
}
